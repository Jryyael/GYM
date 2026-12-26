#!/usr/bin/env node
/**
 * AST-based Temporal Dead Zone (TDZ) detector for React / JS / JSX / TS files.
 * Parses every file in `src/components/` (or CLI args) with `@babel/parser` and reports
 * any synchronous read/write/call of a `const`, `let`, or `class` binding before its
 * declaration completes (including top-level render body, hook arguments, hook `[deps]`,
 * `useMemo` / `useState` factories, IIFEs, and synchronous array callbacks).
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { parse } from '@babel/parser';

const ROOT_DIR = process.cwd();
const DEFAULT_SCAN_DIR = path.join(ROOT_DIR, 'src');
const TARGET_EXTENSIONS = new Set(['.js', '.jsx', '.mjs', '.ts', '.tsx']);
const ALLOWED_GLOBALS = new Set([
  'window',
  'document',
  'navigator',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'fetch',
  'console',
  'setTimeout',
  'clearTimeout',
  'setInterval',
  'clearInterval',
  'queueMicrotask',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'URL',
  'URLSearchParams',
  'Blob',
  'File',
  'FileReader',
  'FormData',
  'AudioContext',
  'webkitAudioContext',
  'Intl',
  'Math',
  'Date',
  'JSON',
  'Object',
  'Array',
  'String',
  'Number',
  'Boolean',
  'Map',
  'Set',
  'WeakMap',
  'WeakSet',
  'Promise',
  'Error',
  'TypeError',
  'RangeError',
  'SyntaxError',
  'RegExp',
  'Symbol',
  'BigInt',
  'Uint8Array',
  'Int8Array',
  'Uint16Array',
  'Int16Array',
  'Uint32Array',
  'Int32Array',
  'Float32Array',
  'Float64Array',
  'ArrayBuffer',
  'DataView',
  'TextEncoder',
  'TextDecoder',
  'crypto',
  'performance',
  'location',
  'history',
  'screen',
  'alert',
  'confirm',
  'prompt',
  'atob',
  'btoa',
  'structuredClone',
  'CustomEvent',
  'Event',
  'MessageChannel',
  'IntersectionObserver',
  'ResizeObserver',
  'MutationObserver',
  'Notification',
  'AbortController',
  'AbortSignal',
  'PopStateEvent',
  'EventSource',
  'DecompressionStream',
  'Headers',
  'Request',
  'Response',
  'Image',
  'Audio',
  'HTMLCanvasElement',
  'HTMLElement',
  'Element',
  'Node',
  'FileList',
  'CanvasRenderingContext2D',
  'WebSocket',
  'BroadcastChannel',
  'Worker',
  'ServiceWorker',
  'caches',
  'getComputedStyle',
  'matchMedia',
  'scrollTo',
  'scrollBy',
  'open',
  'close',
  'print',
  'process',
  'import',
  'undefined',
  'NaN',
  'Infinity',
  'isNaN',
  'isFinite',
  'parseInt',
  'parseFloat',
  'encodeURIComponent',
  'decodeURIComponent',
  'encodeURI',
  'decodeURI',
  'escape',
  'unescape',
  'globalThis',
  'React',
]);
const SYNC_HOOK_FACTORIES = new Set(['useMemo', 'useState']);
const HOOK_WITH_SYNC_ARGS = new Set([
  'useEffect',
  'useLayoutEffect',
  'useInsertionEffect',
  'useMemo',
  'useCallback',
  'useRef',
  'useState',
  'useReducer',
  'useImperativeHandle',
]);
const SYNC_ARRAY_METHODS = new Set([
  'map',
  'flatMap',
  'filter',
  'reduce',
  'reduceRight',
  'find',
  'findIndex',
  'findLast',
  'findLastIndex',
  'some',
  'every',
  'forEach',
  'sort',
  'toSorted',
]);

function collectFiles(entryPath, out = []) {
  if (!fs.existsSync(entryPath)) return out;
  const stat = fs.statSync(entryPath);
  if (stat.isFile()) {
    if (TARGET_EXTENSIONS.has(path.extname(entryPath))) out.push(entryPath);
    return out;
  }
  if (stat.isDirectory()) {
    for (const name of fs.readdirSync(entryPath)) {
      if (name === 'node_modules' || name.startsWith('.')) continue;
      collectFiles(path.join(entryPath, name), out);
    }
  }
  return out;
}

function getCalleeName(callee) {
  if (!callee) return '';
  if (callee.type === 'Identifier') return callee.name;
  if (callee.type === 'MemberExpression' && !callee.computed && callee.property?.type === 'Identifier') {
    return callee.property.name;
  }
  return '';
}

function unwrapParens(node) {
  let cur = node;
  while (cur && cur.type === 'ParenthesizedExpression') {
    cur = cur.expression;
  }
  return cur;
}

function extractPatternNames(pattern, out = []) {
  if (!pattern) return out;
  switch (pattern.type) {
    case 'Identifier':
      out.push(pattern);
      break;
    case 'RestElement':
      extractPatternNames(pattern.argument, out);
      break;
    case 'AssignmentPattern':
      extractPatternNames(pattern.left, out);
      break;
    case 'ArrayPattern':
      for (const el of pattern.elements || []) {
        if (el) extractPatternNames(el, out);
      }
      break;
    case 'ObjectPattern':
      for (const prop of pattern.properties || []) {
        if (prop.type === 'RestElement') extractPatternNames(prop.argument, out);
        else if (prop.type === 'ObjectProperty') extractPatternNames(prop.value, out);
      }
      break;
    default:
      break;
  }
  return out;
}

function getFunctionBodyScopeTarget(fnNode) {
  return fnNode.body && fnNode.body.type === 'BlockStatement' ? fnNode.body : fnNode;
}

/**
 * Pass 1: Build lexical scopes so every Identifier reference resolves to its exact declaring scope.
 */
function buildScopes(ast) {
  const scopeByNode = new WeakMap();
  const parentScopeByScope = new WeakMap();

  function createScope(ownerNode, parentScope) {
    const scope = {
      ownerNode,
      parent: parentScope,
      // name -> { kind, node, initialized, declIdNode }
      bindings: new Map(),
    };
    scopeByNode.set(ownerNode, scope);
    if (parentScope) parentScopeByScope.set(scope, parentScope);
    return scope;
  }

  function declare(scope, idNode, kind) {
    if (!idNode || !idNode.name) return;
    // Allow later hoisting/param refinement without overwriting TDZ bindings unexpectedly
    if (!scope.bindings.has(idNode.name)) {
      scope.bindings.set(idNode.name, {
        name: idNode.name,
        kind, // 'const' | 'let' | 'class' | 'var' | 'function' | 'param' | 'import' | 'catch'
        declIdNode: idNode,
        // var, function, import, and initialized params don't trigger const/let TDZ at body entry
        isTdzKind: kind === 'const' || kind === 'let' || kind === 'class',
        initialized: !(kind === 'const' || kind === 'let' || kind === 'class'),
      });
    }
  }

  function findVarScope(scope) {
    let cur = scope;
    while (cur) {
      const t = cur.ownerNode.type;
      if (
        t === 'Program' ||
        t === 'FunctionDeclaration' ||
        t === 'FunctionExpression' ||
        t === 'ArrowFunctionExpression' ||
        t === 'ObjectMethod' ||
        t === 'ClassMethod' ||
        t === 'ClassPrivateMethod'
      ) {
        return cur;
      }
      cur = cur.parent;
    }
    return scope;
  }

  function scanStatementsForHoistedAndLexical(stmts, blockScope) {
    if (!Array.isArray(stmts)) return;
    for (const stmt of stmts) {
      if (!stmt) continue;
      if (stmt.type === 'VariableDeclaration') {
        const targetScope = stmt.kind === 'var' ? findVarScope(blockScope) : blockScope;
        for (const decl of stmt.declarations || []) {
          for (const idNode of extractPatternNames(decl.id)) {
            declare(targetScope, idNode, stmt.kind);
          }
        }
      } else if (stmt.type === 'FunctionDeclaration' && stmt.id) {
        declare(blockScope, stmt.id, 'function');
      } else if (stmt.type === 'ClassDeclaration' && stmt.id) {
        declare(blockScope, stmt.id, 'class');
      } else if (stmt.type === 'TSEnumDeclaration' && stmt.id) {
        declare(blockScope, stmt.id, 'const');
      } else if (stmt.type === 'ImportDeclaration') {
        if (stmt.importKind !== 'type') {
          for (const spec of stmt.specifiers || []) {
            if (spec.importKind !== 'type' && spec.local) declare(blockScope, spec.local, 'import');
          }
        }
      } else if (stmt.type === 'ExportNamedDeclaration' && stmt.declaration) {
        scanStatementsForHoistedAndLexical([stmt.declaration], blockScope);
      } else if (stmt.type === 'ExportDefaultDeclaration' && stmt.declaration) {
        if (stmt.declaration.type === 'FunctionDeclaration' && stmt.declaration.id) {
          declare(blockScope, stmt.declaration.id, 'function');
        } else if (stmt.declaration.type === 'ClassDeclaration' && stmt.declaration.id) {
          declare(blockScope, stmt.declaration.id, 'class');
        }
      }
    }
  }

  function walkForScopes(node, currentScope) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walkForScopes(item, currentScope);
      return;
    }
    if (!node.type) return;

    if (node.type === 'Program') {
      const rootScope = createScope(node, null);
      scanStatementsForHoistedAndLexical(node.body, rootScope);
      for (const stmt of node.body) walkForScopes(stmt, rootScope);
      return;
    }

    if (
      node.type === 'FunctionDeclaration' ||
      node.type === 'FunctionExpression' ||
      node.type === 'ArrowFunctionExpression' ||
      node.type === 'ObjectMethod' ||
      node.type === 'ClassMethod' ||
      node.type === 'ClassPrivateMethod'
    ) {
      const fnScope = createScope(node, currentScope);
      if (node.id && (node.type === 'FunctionExpression' || node.type === 'FunctionDeclaration')) {
        declare(fnScope, node.id, 'function');
      }
      if (node.type !== 'ArrowFunctionExpression') {
        fnScope.bindings.set('arguments', {
          name: 'arguments',
          kind: 'param',
          declIdNode: node,
          isTdzKind: false,
          initialized: true,
        });
      }
      for (const p of node.params || []) {
        const paramPattern = p.type === 'TSParameterProperty' ? p.parameter : p;
        for (const idNode of extractPatternNames(paramPattern)) {
          declare(fnScope, idNode, 'param');
        }
      }
      for (const p of node.params || []) walkForScopes(p, fnScope);

      if (node.body) {
        if (node.body.type === 'BlockStatement') {
          const bodyScope = createScope(node.body, fnScope);
          scanStatementsForHoistedAndLexical(node.body.body, bodyScope);
          for (const stmt of node.body.body) walkForScopes(stmt, bodyScope);
        } else {
          walkForScopes(node.body, fnScope);
        }
      }
      return;
    }

    if (node.type === 'BlockStatement') {
      const blockScope = createScope(node, currentScope);
      scanStatementsForHoistedAndLexical(node.body, blockScope);
      for (const stmt of node.body) walkForScopes(stmt, blockScope);
      return;
    }

    if (node.type === 'CatchClause') {
      const catchScope = createScope(node, currentScope);
      if (node.param) {
        for (const idNode of extractPatternNames(node.param)) {
          declare(catchScope, idNode, 'catch');
        }
      }
      if (node.body) walkForScopes(node.body, catchScope);
      return;
    }

    if (node.type === 'ForStatement' || node.type === 'ForInStatement' || node.type === 'ForOfStatement') {
      const loopScope = createScope(node, currentScope);
      const initNode = node.type === 'ForStatement' ? node.init : node.left;
      if (initNode && initNode.type === 'VariableDeclaration') {
        const targetScope = initNode.kind === 'var' ? findVarScope(loopScope) : loopScope;
        for (const decl of initNode.declarations || []) {
          for (const idNode of extractPatternNames(decl.id)) {
            declare(targetScope, idNode, initNode.kind);
          }
        }
      }
      for (const key of Object.keys(node)) {
        if (key === 'loc' || key === 'start' || key === 'end' || key === 'type') continue;
        walkForScopes(node[key], loopScope);
      }
      return;
    }

    if (node.type === 'SwitchStatement') {
      walkForScopes(node.discriminant, currentScope);
      const switchScope = createScope(node, currentScope);
      for (const c of node.cases || []) {
        scanStatementsForHoistedAndLexical(c.consequent, switchScope);
      }
      for (const c of node.cases || []) walkForScopes(c, switchScope);
      return;
    }

    for (const key of Object.keys(node)) {
      if (key === 'loc' || key === 'start' || key === 'end' || key === 'type') continue;
      walkForScopes(node[key], currentScope);
    }
  }

  walkForScopes(ast, null);
  return scopeByNode;
}

function resolveBinding(scope, name) {
  let cur = scope;
  while (cur) {
    if (cur.bindings.has(name)) return { scope: cur, binding: cur.bindings.get(name) };
    cur = cur.parent;
  }
  return null;
}

function isHookIdentifier(name) {
  return typeof name === 'string' && /^use[A-Z0-9]/.test(name);
}

/**
 * Pass 3: AST Rules-of-Hooks validator (prevents React error #310):
 * Checks every PascalCase React component and `use[A-Z]*` custom hook with a block body for:
 * 1) Hook calls after an early `return` statement in the component's own control flow
 * 2) Hook calls inside conditional branches (`if`, `else`, `? :`, `&&`, `||`, `??`, `switch`)
 *    or loops (`for`, `for..in`, `for..of`, `while`, `do..while`).
 */
function analyzeHooksRules(ast, filePath) {
  const hookErrors = [];
  const reported = new Set();

  function addHookError(callNode, hookName, reason) {
    const line = callNode.loc?.start?.line ?? 0;
    const col = (callNode.loc?.start?.column ?? 0) + 1;
    const key = `${line}:${col}:${hookName}:${reason}`;
    if (reported.has(key)) return;
    reported.add(key);
    hookErrors.push({ filePath, line, col, hookName, reason });
  }

  function findFirstEarlyReturnLine(fnNode) {
    let firstReturnLine = null;
    function walkStmtForReturn(node) {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        for (const item of node) walkStmtForReturn(item);
        return;
      }
      if (
        node.type === 'FunctionDeclaration' ||
        node.type === 'FunctionExpression' ||
        node.type === 'ArrowFunctionExpression' ||
        node.type === 'ObjectMethod' ||
        node.type === 'ClassMethod'
      ) {
        return;
      }
      if (node.type === 'ReturnStatement') {
        const line = node.loc?.start?.line ?? 0;
        if (firstReturnLine === null || line < firstReturnLine) {
          firstReturnLine = line;
        }
        return;
      }
      for (const k of Object.keys(node)) {
        if (k === 'loc' || k === 'start' || k === 'end' || k === 'type') continue;
        walkStmtForReturn(node[k]);
      }
    }
    walkStmtForReturn(fnNode.body);
    return firstReturnLine;
  }

  function inspectHookOwner(fnNode, ownerName) {
    if (!fnNode.body || fnNode.body.type !== 'BlockStatement') return;
    const firstReturnLine = findFirstEarlyReturnLine(fnNode);

    function walkBody(node, branchContext) {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        for (const item of node) walkBody(item, branchContext);
        return;
      }
      // Do not descend into nested callbacks/functions/inner components
      if (
        node !== fnNode.body &&
        (node.type === 'FunctionDeclaration' ||
          node.type === 'FunctionExpression' ||
          node.type === 'ArrowFunctionExpression' ||
          node.type === 'ObjectMethod' ||
          node.type === 'ClassMethod')
      ) {
        return;
      }

      if (node.type === 'CallExpression' || node.type === 'OptionalCallExpression') {
        const calleeName = getCalleeName(node.callee);
        if (isHookIdentifier(calleeName)) {
          const line = node.loc?.start?.line ?? 0;
          if (branchContext) {
            addHookError(
              node,
              calleeName,
              `llamado condicionalmente o en bucle (${branchContext}) dentro de '${ownerName}'`
            );
          } else if (firstReturnLine !== null && line > firstReturnLine) {
            addHookError(
              node,
              calleeName,
              `llamado después de un 'return' temprano (línea ${firstReturnLine}) en '${ownerName}'`
            );
          }
        }
      }

      if (node.type === 'IfStatement') {
        walkBody(node.test, branchContext);
        walkBody(node.consequent, branchContext || `if@${node.loc?.start?.line}`);
        if (node.alternate) walkBody(node.alternate, branchContext || `else@${node.loc?.start?.line}`);
        return;
      }
      if (node.type === 'ConditionalExpression') {
        walkBody(node.test, branchContext);
        walkBody(node.consequent, branchContext || `?:@${node.loc?.start?.line}`);
        walkBody(node.alternate, branchContext || `?:@${node.loc?.start?.line}`);
        return;
      }
      if (node.type === 'LogicalExpression') {
        walkBody(node.left, branchContext);
        walkBody(node.right, branchContext || `${node.operator}@${node.loc?.start?.line}`);
        return;
      }
      if (
        node.type === 'ForStatement' ||
        node.type === 'ForInStatement' ||
        node.type === 'ForOfStatement' ||
        node.type === 'WhileStatement' ||
        node.type === 'DoWhileStatement' ||
        node.type === 'SwitchStatement'
      ) {
        const tag = `${node.type}@${node.loc?.start?.line}`;
        for (const k of Object.keys(node)) {
          if (k === 'loc' || k === 'start' || k === 'end' || k === 'type') continue;
          if (node.type === 'SwitchStatement' && k === 'discriminant') {
            walkBody(node[k], branchContext);
          } else {
            walkBody(node[k], branchContext || tag);
          }
        }
        return;
      }

      for (const k of Object.keys(node)) {
        if (k === 'loc' || k === 'start' || k === 'end' || k === 'type') continue;
        walkBody(node[k], branchContext);
      }
    }

    walkBody(fnNode.body, null);
  }

  function resolveFnOwnerName(node, parent) {
    if (node.id?.type === 'Identifier' && node.id.name) return node.id.name;
    if (parent?.type === 'VariableDeclarator' && parent.id?.type === 'Identifier') return parent.id.name;
    if (parent?.type === 'ExportDefaultDeclaration') return 'DefaultExportComponent';
    // React.memo((props) => ...) / React.forwardRef((props, ref) => ...)
    if (parent?.type === 'CallExpression') {
      const wrapperName = getCalleeName(parent.callee);
      if (wrapperName === 'memo' || wrapperName === 'forwardRef') {
        return `${wrapperName}Component`;
      }
    }
    return '';
  }

  function visitAllFunctions(node, parent) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) visitAllFunctions(item, parent);
      return;
    }
    if (
      node.type === 'FunctionDeclaration' ||
      node.type === 'FunctionExpression' ||
      node.type === 'ArrowFunctionExpression'
    ) {
      const ownerName = resolveFnOwnerName(node, parent);
      if (ownerName && (/^[A-Z]/.test(ownerName) || /^use[A-Z0-9]/.test(ownerName))) {
        inspectHookOwner(node, ownerName);
      }
    }
    for (const k of Object.keys(node)) {
      if (k === 'loc' || k === 'start' || k === 'end' || k === 'type') continue;
      visitAllFunctions(node[k], node);
    }
  }

  visitAllFunctions(ast, null);
  return hookErrors;
}

/**
 * Pass 2: Traverse in execution order, tracking which TDZ bindings have initialized
 * and reporting synchronous accesses before initialization.
 */
function analyzeFile(filePath, code) {
  const isTs = filePath.endsWith('.ts') || filePath.endsWith('.tsx');
  const ast = parse(code, {
    sourceType: 'module',
    plugins: ['jsx', ...(isTs ? ['typescript'] : [])],
    errorRecovery: false,
  });

  const hookErrors = analyzeHooksRules(ast, filePath);
  const scopeByNode = buildScopes(ast);
  const errors = [];
  const reportedKeys = new Set();

  function recordError(idNode, binding) {
    const line = idNode.loc?.start?.line ?? 0;
    const col = (idNode.loc?.start?.column ?? 0) + 1;
    const declLine = binding.declIdNode?.loc?.start?.line ?? 0;
    const key = `${line}:${col}:${idNode.name}:${declLine}`;
    if (reportedKeys.has(key)) return;
    reportedKeys.add(key);
    errors.push({
      filePath,
      line,
      col,
      name: idNode.name,
      kind: binding.kind,
      declLine,
    });
  }

  function checkIdentifierRef(idNode, scope, syncDepth) {
    if (!idNode || idNode.type !== 'Identifier' || syncDepth <= 0) return;
    const resolved = resolveBinding(scope, idNode.name);
    if (!resolved) return;
    const { binding } = resolved;
    if (binding.isTdzKind && !binding.initialized) {
      recordError(idNode, binding);
    }
  }

  function markPatternInitialized(pattern, scope, markTarget) {
    for (const idNode of extractPatternNames(pattern)) {
      const b = scope.bindings.get(idNode.name);
      if (b) b.initialized = markTarget;
    }
  }

  function walkAssignmentTargetPattern(pattern, scope, syncDepth) {
    if (!pattern) return;
    switch (pattern.type) {
      case 'Identifier':
        checkIdentifierRefScoped(pattern, scope);
        break;
      case 'AssignmentPattern':
        walkAssignmentTargetPattern(pattern.left, scope, syncDepth);
        walkNode(pattern.right, scope, syncDepth);
        break;
      case 'RestElement':
        walkAssignmentTargetPattern(pattern.argument, scope, syncDepth);
        break;
      case 'ArrayPattern':
        for (const el of pattern.elements || []) {
          if (el) walkAssignmentTargetPattern(el, scope, syncDepth);
        }
        break;
      case 'ObjectPattern':
        for (const prop of pattern.properties || []) {
          if (prop.type === 'RestElement') walkAssignmentTargetPattern(prop.argument, scope, syncDepth);
          else if (prop.type === 'ObjectProperty') {
            if (prop.computed) walkNode(prop.key, scope, syncDepth);
            walkAssignmentTargetPattern(prop.value, scope, syncDepth);
          }
        }
        break;
      case 'MemberExpression':
      case 'OptionalMemberExpression':
        walkNode(pattern, scope, syncDepth);
        break;
      default:
        break;
    }
  }

  function walkPatternDefaults(pattern, scope, syncDepth) {
    if (!pattern) return;
    switch (pattern.type) {
      case 'AssignmentPattern':
        walkPatternDefaults(pattern.left, scope, syncDepth);
        walkNode(pattern.right, scope, syncDepth);
        break;
      case 'RestElement':
        walkPatternDefaults(pattern.argument, scope, syncDepth);
        break;
      case 'ArrayPattern':
        for (const el of pattern.elements || []) {
          if (el) walkPatternDefaults(el, scope, syncDepth);
        }
        break;
      case 'ObjectPattern':
        for (const prop of pattern.properties || []) {
          if (prop.type === 'RestElement') walkPatternDefaults(prop.argument, scope, syncDepth);
          else if (prop.type === 'ObjectProperty') {
            if (prop.computed) walkNode(prop.key, scope, syncDepth);
            walkPatternDefaults(prop.value, scope, syncDepth);
          }
        }
        break;
      default:
        break;
    }
  }

  function walkFunction(fnNode, outerScope, isInvokedSync) {
    const fnScope = scopeByNode.get(fnNode) || outerScope;
    // Note: if deferred (isInvokedSync === false), we reset syncDepth to 1 inside fn's own scope
    // for detecting TDZ *within* fn itself, while outer bindings keep their current initialized flags.
    // Wait: for outer bindings declared AFTER this deferred function in outer scope, when the
    // deferred function runs later (e.g. click/effect), outer top-level statements will ALREADY
    // have initialized! So inside a DEFERRED function, only check bindings belonging to scopes
    // AT OR INSIDE fnScope, NOT outer bindings declared lower down!
    // Conversely, if isInvokedSync === true (IIFE, useMemo, useState, array sync method),
    // outer uninitialized TDZ bindings ARE still in TDZ!
    walkFunctionBodyWithMode(fnNode, fnScope, isInvokedSync);
  }

  // Track which scopes are currently active in synchronous execution
  const activeSyncScopes = new Set();

  function isScopeCheckedSync(scope) {
    return activeSyncScopes.has(scope);
  }

  function checkIdentifierRefScoped(idNode, scope) {
    if (!idNode || idNode.type !== 'Identifier') return;
    const resolved = resolveBinding(scope, idNode.name);
    if (!resolved) return;
    if (!isScopeCheckedSync(resolved.scope)) return;
    if (resolved.binding.isTdzKind && !resolved.binding.initialized) {
      recordError(idNode, resolved.binding);
    }
  }

  function walkFunctionBodyWithMode(fnNode, fnScope, runsSyncInOuter) {
    // If this function runs deferred (e.g., React component callback, event handler, useEffect),
    // outer top-level statements will already have initialized when the function is called.
    const savedActiveScopes = runsSyncInOuter ? null : new Set(activeSyncScopes);
    if (!runsSyncInOuter) {
      activeSyncScopes.clear();
    }
    activeSyncScopes.add(fnScope);

    // Evaluate default param expressions within the active scope context (deferred for normal functions)
    for (const p of fnNode.params || []) {
      walkPatternDefaults(p, fnScope, 1);
    }

    if (fnNode.body) {
      if (fnNode.body.type === 'BlockStatement') {
        const bodyScope = scopeByNode.get(fnNode.body) || fnScope;
        activeSyncScopes.add(bodyScope);
        for (const stmt of fnNode.body.body) {
          walkNode(stmt, bodyScope, 1);
        }
        activeSyncScopes.delete(bodyScope);
      } else {
        walkNode(fnNode.body, fnScope, 1);
      }
    }

    activeSyncScopes.delete(fnScope);
    if (!runsSyncInOuter && savedActiveScopes) {
      for (const s of savedActiveScopes) activeSyncScopes.add(s);
    }
  }

  function walkCallArguments(callNode, scope, syncDepth) {
    const calleeName = getCalleeName(callNode.callee);
    const unwrappedCallee = unwrapParens(callNode.callee);
    const isDirectIife =
      unwrappedCallee &&
      (unwrappedCallee.type === 'FunctionExpression' ||
        unwrappedCallee.type === 'ArrowFunctionExpression');

    if (isDirectIife) {
      walkFunction(unwrappedCallee, scope, true);
      for (const arg of callNode.arguments || []) {
        walkNode(arg, scope, syncDepth);
      }
      return;
    }

    walkNode(callNode.callee, scope, syncDepth);

    const args = callNode.arguments || [];
    for (let i = 0; i < args.length; i += 1) {
      const arg = args[i];
      const unwrappedArg = unwrapParens(arg);
      const isFnArg =
        unwrappedArg &&
        (unwrappedArg.type === 'FunctionExpression' ||
          unwrappedArg.type === 'ArrowFunctionExpression');

      if (isFnArg) {
        // React hooks whose first callback runs synchronously during render: useMemo, useState
        if (i === 0 && SYNC_HOOK_FACTORIES.has(calleeName)) {
          walkFunction(unwrappedArg, scope, true);
          continue;
        }
        // Array.prototype.map/filter/reduce/find/sort/forEach/some/every run synchronously during render
        if (
          i === 0 &&
          callNode.callee.type === 'MemberExpression' &&
          SYNC_ARRAY_METHODS.has(calleeName)
        ) {
          walkFunction(unwrappedArg, scope, true);
          continue;
        }
        // Other function arguments (useEffect, useCallback, setTimeout, onClick, etc.) run deferred
        walkFunction(unwrappedArg, scope, false);
        continue;
      }

      // Non-function arguments (e.g. initial values, `[deps]` arrays in useEffect/useMemo/useCallback)
      // are ALWAYS evaluated synchronously!
      walkNode(arg, scope, syncDepth);
    }
  }

  function walkNode(node, scope, syncDepth) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walkNode(item, scope, syncDepth);
      return;
    }

    switch (node.type) {
      case 'Program': {
        const rootScope = scopeByNode.get(node);
        activeSyncScopes.add(rootScope);
        for (const stmt of node.body) {
          walkNode(stmt, rootScope, 1);
        }
        activeSyncScopes.delete(rootScope);
        break;
      }

      case 'BlockStatement': {
        const blockScope = scopeByNode.get(node) || scope;
        activeSyncScopes.add(blockScope);
        for (const stmt of node.body) {
          walkNode(stmt, blockScope, syncDepth);
        }
        activeSyncScopes.delete(blockScope);
        break;
      }

      case 'VariableDeclaration': {
        for (const decl of node.declarations || []) {
          walkPatternDefaults(decl.id, scope, syncDepth);
          if (decl.init) {
            walkNode(decl.init, scope, syncDepth);
          }
          if (node.kind === 'const' || node.kind === 'let') {
            markPatternInitialized(decl.id, scope, true);
          }
        }
        break;
      }

      case 'ClassDeclaration': {
        if (node.superClass) walkNode(node.superClass, scope, syncDepth);
        walkNode(node.body, scope, syncDepth);
        if (node.id) {
          const b = scope.bindings.get(node.id.name);
          if (b) b.initialized = true;
        }
        break;
      }

      case 'FunctionDeclaration': {
        // Hoisted declaration; body only executes when called later.
        walkFunction(node, scope, false);
        break;
      }

      case 'FunctionExpression':
      case 'ArrowFunctionExpression': {
        walkFunction(node, scope, false);
        break;
      }

      case 'ObjectMethod':
      case 'ClassMethod':
      case 'ClassPrivateMethod': {
        if (node.computed && node.key) walkNode(node.key, scope, syncDepth);
        walkFunction(node, scope, false);
        break;
      }

      case 'CallExpression':
      case 'OptionalCallExpression':
      case 'NewExpression': {
        if (node.type === 'NewExpression') {
          walkNode(node.callee, scope, syncDepth);
          for (const arg of node.arguments || []) walkNode(arg, scope, syncDepth);
        } else {
          walkCallArguments(node, scope, syncDepth);
        }
        break;
      }

      case 'Identifier': {
        checkIdentifierRefScoped(node, scope);
        break;
      }

      case 'MemberExpression':
      case 'OptionalMemberExpression': {
        walkNode(node.object, scope, syncDepth);
        if (node.computed) walkNode(node.property, scope, syncDepth);
        break;
      }

      case 'ObjectProperty': {
        if (node.computed) walkNode(node.key, scope, syncDepth);
        walkNode(node.value, scope, syncDepth);
        break;
      }

      case 'AssignmentExpression': {
        // Both LHS variable target (Identifier, destructuring, or member expr) and RHS run synchronously
        walkAssignmentTargetPattern(node.left, scope, syncDepth);
        walkNode(node.right, scope, syncDepth);
        break;
      }

      case 'UpdateExpression': {
        walkNode(node.argument, scope, syncDepth);
        break;
      }

      case 'JSXOpeningElement': {
        if (node.name?.type === 'JSXIdentifier') {
          const name = node.name.name;
          if (/^[A-Z]/.test(name)) {
            const resolved = resolveBinding(scope, name);
            if (resolved && isScopeCheckedSync(resolved.scope)) {
              if (resolved.binding.isTdzKind && !resolved.binding.initialized) {
                recordError({ ...node.name, type: 'Identifier', name }, resolved.binding);
              }
            }
          }
        } else if (node.name?.type === 'JSXMemberExpression') {
          let root = node.name;
          while (root && root.type === 'JSXMemberExpression') root = root.object;
          if (root?.type === 'JSXIdentifier') {
            const resolved = resolveBinding(scope, root.name);
            if (resolved && isScopeCheckedSync(resolved.scope)) {
              if (resolved.binding.isTdzKind && !resolved.binding.initialized) {
                recordError({ ...root, type: 'Identifier', name: root.name }, resolved.binding);
              }
            }
          }
        }
        for (const attr of node.attributes || []) walkNode(attr, scope, syncDepth);
        break;
      }

      case 'JSXAttribute': {
        if (node.value) walkNode(node.value, scope, syncDepth);
        break;
      }

      case 'JSXClosingElement':
      case 'JSXText':
      case 'Literal':
      case 'NumericLiteral':
      case 'StringLiteral':
      case 'BooleanLiteral':
      case 'NullLiteral':
      case 'RegExpLiteral':
      case 'BigIntLiteral':
      case 'ImportDeclaration':
      case 'TSTypeAnnotation':
      case 'TSInterfaceDeclaration':
      case 'TSTypeAliasDeclaration':
      case 'TSAsExpression':
      case 'TSTypeAssertion': {
        if (node.type === 'TSAsExpression' || node.type === 'TSTypeAssertion') {
          walkNode(node.expression, scope, syncDepth);
        }
        break;
      }

      case 'CatchClause': {
        const catchScope = scopeByNode.get(node) || scope;
        activeSyncScopes.add(catchScope);
        if (node.body) walkNode(node.body, catchScope, syncDepth);
        activeSyncScopes.delete(catchScope);
        break;
      }

      case 'ForStatement':
      case 'ForInStatement':
      case 'ForOfStatement': {
        const loopScope = scopeByNode.get(node) || scope;
        activeSyncScopes.add(loopScope);
        if (node.type === 'ForStatement') {
          if (node.init) walkNode(node.init, loopScope, syncDepth);
          if (node.test) walkNode(node.test, loopScope, syncDepth);
          if (node.update) walkNode(node.update, loopScope, syncDepth);
        } else {
          if (node.right) walkNode(node.right, loopScope, syncDepth);
          if (node.left?.type === 'VariableDeclaration') {
            for (const d of node.left.declarations || []) {
              markPatternInitialized(d.id, loopScope, true);
            }
          } else if (node.left) {
            walkNode(node.left, loopScope, syncDepth);
          }
        }
        if (node.body) walkNode(node.body, loopScope, syncDepth);
        activeSyncScopes.delete(loopScope);
        break;
      }

      case 'SwitchStatement': {
        walkNode(node.discriminant, scope, syncDepth);
        const switchScope = scopeByNode.get(node) || scope;
        activeSyncScopes.add(switchScope);
        for (const c of node.cases || []) walkNode(c, switchScope, syncDepth);
        activeSyncScopes.delete(switchScope);
        break;
      }

      default: {
        for (const key of Object.keys(node)) {
          if (key === 'loc' || key === 'start' || key === 'end' || key === 'type') continue;
          walkNode(node[key], scope, syncDepth);
        }
        break;
      }
    }
  }

  walkNode(ast, null, 1);
  const undefErrors = analyzeNoUndef(ast, scopeByNode, filePath);
  return { tdzErrors: errors, hookErrors, undefErrors };
}

/**
 * Pass 4: AST undeclared-identifier validator (`no-undef`) across all scopes (sync + deferred).
 */
function analyzeNoUndef(ast, scopeByNode, filePath) {
  const undefErrors = [];
  const reported = new Set();

  function recordUndef(idNode, nameOverride) {
    const name = nameOverride || idNode?.name;
    if (!name || ALLOWED_GLOBALS.has(name)) return;
    const line = idNode?.loc?.start?.line ?? 0;
    const col = (idNode?.loc?.start?.column ?? 0) + 1;
    const key = `${line}:${col}:${name}`;
    if (reported.has(key)) return;
    reported.add(key);
    undefErrors.push({ filePath, line, col, name });
  }

  function walkPatternDefaultsAndComputed(pattern, scope) {
    if (!pattern) return;
    switch (pattern.type) {
      case 'AssignmentPattern':
        walkPatternDefaultsAndComputed(pattern.left, scope);
        walk(pattern.right, scope);
        break;
      case 'RestElement':
        walkPatternDefaultsAndComputed(pattern.argument, scope);
        break;
      case 'TSParameterProperty':
        walkPatternDefaultsAndComputed(pattern.parameter, scope);
        break;
      case 'ArrayPattern':
        for (const el of pattern.elements || []) {
          if (el) walkPatternDefaultsAndComputed(el, scope);
        }
        break;
      case 'ObjectPattern':
        for (const prop of pattern.properties || []) {
          if (prop.type === 'RestElement') {
            walkPatternDefaultsAndComputed(prop.argument, scope);
          } else if (prop.type === 'ObjectProperty') {
            if (prop.computed) walk(prop.key, scope);
            walkPatternDefaultsAndComputed(prop.value, scope);
          }
        }
        break;
      default:
        break;
    }
  }

  function walkAssignmentLeft(pattern, scope) {
    if (!pattern) return;
    switch (pattern.type) {
      case 'Identifier':
        walk(pattern, scope);
        break;
      case 'AssignmentPattern':
        walkAssignmentLeft(pattern.left, scope);
        walk(pattern.right, scope);
        break;
      case 'RestElement':
        walkAssignmentLeft(pattern.argument, scope);
        break;
      case 'ArrayPattern':
        for (const el of pattern.elements || []) {
          if (el) walkAssignmentLeft(el, scope);
        }
        break;
      case 'ObjectPattern':
        for (const prop of pattern.properties || []) {
          if (prop.type === 'RestElement') {
            walkAssignmentLeft(prop.argument, scope);
          } else if (prop.type === 'ObjectProperty') {
            if (prop.computed) walk(prop.key, scope);
            walkAssignmentLeft(prop.value, scope);
          }
        }
        break;
      default:
        walk(pattern, scope);
        break;
    }
  }

  function walk(node, scope) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item, scope);
      return;
    }
    if (!node.type) return;

    const t = node.type;
    if (
      t.startsWith('TS') &&
      t !== 'TSAsExpression' &&
      t !== 'TSTypeAssertion' &&
      t !== 'TSNonNullExpression' &&
      t !== 'TSSatisfiesExpression'
    ) {
      return;
    }

    switch (t) {
      case 'Program': {
        const rootScope = scopeByNode.get(node) || scope;
        for (const stmt of node.body || []) walk(stmt, rootScope);
        break;
      }
      case 'BlockStatement': {
        const blockScope = scopeByNode.get(node) || scope;
        for (const stmt of node.body || []) walk(stmt, blockScope);
        break;
      }
      case 'CatchClause': {
        const catchScope = scopeByNode.get(node) || scope;
        if (node.param) walkPatternDefaultsAndComputed(node.param, catchScope);
        if (node.body) walk(node.body, catchScope);
        break;
      }
      case 'ForStatement':
      case 'ForInStatement':
      case 'ForOfStatement': {
        const loopScope = scopeByNode.get(node) || scope;
        if (t === 'ForStatement') {
          if (node.init) walk(node.init, loopScope);
          if (node.test) walk(node.test, loopScope);
          if (node.update) walk(node.update, loopScope);
        } else {
          if (node.right) walk(node.right, loopScope);
          if (node.left?.type === 'VariableDeclaration') {
            walk(node.left, loopScope);
          } else if (node.left) {
            walkAssignmentLeft(node.left, loopScope);
          }
        }
        if (node.body) walk(node.body, loopScope);
        break;
      }
      case 'SwitchStatement': {
        walk(node.discriminant, scope);
        const switchScope = scopeByNode.get(node) || scope;
        for (const c of node.cases || []) {
          if (c.test) walk(c.test, switchScope);
          for (const st of c.consequent || []) walk(st, switchScope);
        }
        break;
      }
      case 'FunctionDeclaration':
      case 'FunctionExpression':
      case 'ArrowFunctionExpression':
      case 'ObjectMethod':
      case 'ClassMethod':
      case 'ClassPrivateMethod': {
        if ((t === 'ObjectMethod' || t === 'ClassMethod') && node.computed && node.key) {
          walk(node.key, scope);
        }
        const fnScope = scopeByNode.get(node) || scope;
        for (const p of node.params || []) {
          walkPatternDefaultsAndComputed(p, fnScope);
        }
        if (node.body) walk(node.body, fnScope);
        break;
      }
      case 'ClassDeclaration':
      case 'ClassExpression': {
        if (node.superClass) walk(node.superClass, scope);
        if (node.body) walk(node.body, scope);
        break;
      }
      case 'ClassProperty':
      case 'ClassPrivateProperty':
      case 'PropertyDefinition': {
        if (node.computed && node.key) walk(node.key, scope);
        if (node.value) walk(node.value, scope);
        break;
      }
      case 'VariableDeclaration': {
        for (const decl of node.declarations || []) {
          walkPatternDefaultsAndComputed(decl.id, scope);
          if (decl.init) walk(decl.init, scope);
        }
        break;
      }
      case 'AssignmentExpression': {
        walkAssignmentLeft(node.left, scope);
        walk(node.right, scope);
        break;
      }
      case 'UnaryExpression': {
        if (node.operator === 'typeof' && node.argument?.type === 'Identifier') {
          break;
        }
        walk(node.argument, scope);
        break;
      }
      case 'MemberExpression':
      case 'OptionalMemberExpression': {
        walk(node.object, scope);
        if (node.computed) walk(node.property, scope);
        break;
      }
      case 'ObjectProperty': {
        if (node.computed) walk(node.key, scope);
        walk(node.value, scope);
        break;
      }
      case 'ImportDeclaration':
      case 'ExportAllDeclaration':
      case 'MetaProperty':
      case 'BreakStatement':
      case 'ContinueStatement':
      case 'JSXClosingElement':
      case 'JSXText':
      case 'Literal':
      case 'NumericLiteral':
      case 'StringLiteral':
      case 'BooleanLiteral':
      case 'NullLiteral':
      case 'RegExpLiteral':
      case 'BigIntLiteral':
        break;
      case 'ExportNamedDeclaration': {
        if (node.declaration) {
          walk(node.declaration, scope);
        } else if (!node.source && Array.isArray(node.specifiers)) {
          for (const spec of node.specifiers) {
            if (spec.local?.type === 'Identifier') walk(spec.local, scope);
          }
        }
        break;
      }
      case 'ExportDefaultDeclaration': {
        if (node.declaration) walk(node.declaration, scope);
        break;
      }
      case 'LabeledStatement': {
        if (node.body) walk(node.body, scope);
        break;
      }
      case 'JSXOpeningElement': {
        if (node.name?.type === 'JSXIdentifier') {
          const jsxName = node.name.name;
          if (/^[A-Z]/.test(jsxName) && !resolveBinding(scope, jsxName)) {
            recordUndef(node.name, jsxName);
          }
        } else if (node.name?.type === 'JSXMemberExpression') {
          let root = node.name;
          while (root && root.type === 'JSXMemberExpression') root = root.object;
          if (root?.type === 'JSXIdentifier' && !resolveBinding(scope, root.name)) {
            recordUndef(root, root.name);
          }
        }
        for (const attr of node.attributes || []) walk(attr, scope);
        break;
      }
      case 'JSXAttribute': {
        if (node.value) walk(node.value, scope);
        break;
      }
      case 'TSAsExpression':
      case 'TSTypeAssertion':
      case 'TSNonNullExpression':
      case 'TSSatisfiesExpression': {
        walk(node.expression, scope);
        break;
      }
      case 'Identifier': {
        if (!resolveBinding(scope, node.name)) {
          recordUndef(node);
        }
        break;
      }
      default: {
        for (const k of Object.keys(node)) {
          if (k === 'loc' || k === 'start' || k === 'end' || k === 'type') continue;
          walk(node[k], scope);
        }
        break;
      }
    }
  }

  walk(ast, null);
  return undefErrors;
}

const cliArgs = process.argv.slice(2);
const scanRoots = cliArgs.length > 0 ? cliArgs.map((a) => path.resolve(ROOT_DIR, a)) : [DEFAULT_SCAN_DIR];
const files = [];
for (const r of scanRoots) collectFiles(r, files);

let totalTdzErrors = 0;
let totalHookErrors = 0;
let totalUndefErrors = 0;
for (const f of files) {
  const code = fs.readFileSync(f, 'utf8');
  let result = { tdzErrors: [], hookErrors: [], undefErrors: [] };
  try {
    result = analyzeFile(f, code);
  } catch (err) {
    console.error(`[check-tdz] Error parseando ${path.relative(ROOT_DIR, f)}: ${err.message}`);
    process.exit(1);
  }
  const rel = path.relative(ROOT_DIR, f).replace(/\\/g, '/');
  for (const err of result.tdzErrors) {
    totalTdzErrors += 1;
    console.error(
      `[TDZ ERROR] ${rel}:${err.line}:${err.col} — '${err.name}' (${err.kind}) leído síncronamente antes de su declaración en línea ${err.declLine}.`
    );
  }
  for (const err of result.hookErrors) {
    totalHookErrors += 1;
    console.error(
      `[HOOKS ERROR #310] ${rel}:${err.line}:${err.col} — Hook '${err.hookName}' ${err.reason}.`
    );
  }
  for (const err of result.undefErrors) {
    totalUndefErrors += 1;
    console.error(
      `[UNDEF ERROR (no-undef)] ${rel}:${err.line}:${err.col} — Identificador no declarado '${err.name}'.`
    );
  }
}

if (totalTdzErrors > 0 || totalHookErrors > 0 || totalUndefErrors > 0) {
  console.error(
    `\n[check-tdz] Falló: ${totalTdzErrors} error(es) TDZ, ${totalHookErrors} error(es) de Rules of Hooks y ${totalUndefErrors} error(es) no-undef detectado(s).`
  );
  process.exit(1);
}

console.log(
  `[check-tdz] OK: ${files.length} archivo(s) analizados con 0 errores TDZ, 0 errores de Hooks y 0 errores no-undef.`
);
