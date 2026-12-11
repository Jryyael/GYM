import React, { useState } from 'react';
import { Barcode, PackagePlus, Trash2, X } from 'lucide-react';
import { formatMXN } from '../utils/storage';
import ImagePickerField from './ImagePickerField';
import ProductCategoryBadge, {
  PRODUCT_CATEGORY_OPTIONS,
  getCategoryDisplayLabel,
  resolveProductCategoryKey,
} from './ProductCategoryBadge';

export default function ProductFormModal({
  product,
  products = [],
  initialBarcode = '',
  theme,
  onClose,
  onSaveProduct,
  onDeleteProduct,
  onRestockAndPrice,
}) {
  const isEditing = Boolean(product);
  const [mode, setMode] = useState(isEditing ? 'create' : 'create'); // 'create' | 'restock'

  // Create / Edit fields
  const [nombre, setNombre] = useState(product?.nombre || '');
  const [barcode, setBarcode] = useState(product?.barcode || initialBarcode || '');
  const [sku, setSku] = useState(product?.sku || '');
  const [categoria, setCategoria] = useState(() =>
    resolveProductCategoryKey(product?.categoria, product?.nombre)
  );
  const [precioMXN, setPrecioMXN] = useState(product?.precioMXN ?? 45);
  const [costoMXN, setCostoMXN] = useState(product?.costoMXN ?? '');
  const [stock, setStock] = useState(product?.stock ?? 20);
  const [stockMinimo, setStockMinimo] = useState(product?.stockMinimo ?? 6);
  const [unidad, setUnidad] = useState(product?.unidad || 'unidad');
  const [unidadesPorEnvase, setUnidadesPorEnvase] = useState(product?.unidadesPorEnvase ?? 30);
  const [imagenUrl, setImagenUrl] = useState(product?.imagenUrl || '');

  // Restock existing product fields
  const [selectedExistingId, setSelectedExistingId] = useState(products[0]?.id || '');
  const selectedExisting = products.find((p) => p.id === selectedExistingId) || products[0];
  const [addUnits, setAddUnits] = useState(12);
  const [updatedPrice, setUpdatedPrice] = useState(selectedExisting?.precioMXN ?? 45);

  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleSelectExisting = (id) => {
    setSelectedExistingId(id);
    const found = products.find((p) => p.id === id);
    if (found) setUpdatedPrice(found.precioMXN);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting || isDeleting) return;

    if (!isEditing && mode === 'restock') {
      if (!selectedExisting) {
        setError('No hay productos registrados para surtir.');
        return;
      }
      const qtyToAdd = Number(addUnits);
      const nextPrice = Number(updatedPrice);
      if (!Number.isFinite(qtyToAdd) || qtyToAdd < 0) {
        setError('La cantidad a sumar debe ser 0 o mayor.');
        return;
      }
      if (!Number.isFinite(nextPrice) || nextPrice <= 0) {
        setError('El precio debe ser mayor a 0.');
        return;
      }

      setIsSubmitting(true);
      setError('');
      try {
        await onRestockAndPrice?.({
          product: selectedExisting,
          addUnits: Math.round(qtyToAdd),
          newPrice: Math.round(nextPrice),
        });
      } catch (err) {
        setError(err?.message || 'No se pudo actualizar el stock.');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    const cleanName = nombre.trim();
    if (!cleanName) {
      setError('Ingresa el nombre del producto o scoop.');
      return;
    }

    setIsSubmitting(true);
    setError('');

    try {
      const categoryLabel = getCategoryDisplayLabel(categoria, cleanName);
      const generatedId = `PRD-${Date.now().toString(36).toUpperCase()}-${Math.random()
        .toString(36)
        .slice(2, 5)
        .toUpperCase()}`;
      const res = await onSaveProduct({
        id: product?.id || generatedId,
        barcode: barcode.trim(),
        sku: sku.trim(),
        nombre: cleanName,
        categoria: categoryLabel,
        precioMXN: Math.max(1, Number(precioMXN) || 0),
        ...(costoMXN !== '' && Number(costoMXN) >= 0 ? { costoMXN: Number(costoMXN) } : {}),
        stock: Math.max(0, Number(stock) || 0),
        stockMinimo: Math.max(1, Number(stockMinimo) || 5),
        unidad: unidad.trim() || 'unidad',
        ...(categoria === 'scoop'
          ? { unidadesPorEnvase: Math.max(1, Number(unidadesPorEnvase) || 30) }
          : {}),
        imagenUrl,
        activo: product?.activo !== false,
        is_active: product?.is_active !== false,
      });
      if (res === false || res?.ok === false) {
        setError(res?.message || 'No se pudo guardar el producto.');
      }
    } catch (err) {
      setError(err?.message || 'Error al guardar producto.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteClick = async () => {
    if (!product?.id || !onDeleteProduct || isDeleting || isSubmitting) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setIsDeleting(true);
    setError('');
    try {
      const res = await onDeleteProduct(product);
      if (res === false || res?.ok === false) {
        setError(res?.message || 'No se pudo eliminar el producto.');
      }
    } catch (err) {
      setError(err?.message || 'Error al eliminar producto.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <PackagePlus className="h-4 w-4 text-neutral-900" />
            <h3 className="text-sm font-bold text-neutral-950">
              {isEditing ? `Editar ${product.nombre}` : 'Nueva Mercancía / Surtir Stock'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-900 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          {!isEditing && products.length > 0 && (
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-neutral-200 bg-neutral-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('create');
                  setError('');
                }}
                className={`rounded-lg py-1.5 text-xs font-semibold cursor-pointer ${
                  mode === 'create' ? 'bg-white text-neutral-950 shadow-xs' : 'text-neutral-600'
                }`}
              >
                Producto nuevo
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('restock');
                  setError('');
                }}
                className={`rounded-lg py-1.5 text-xs font-semibold cursor-pointer ${
                  mode === 'restock' ? 'bg-white text-neutral-950 shadow-xs' : 'text-neutral-600'
                }`}
              >
                Sumar stock / precio
              </button>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-neutral-300 bg-neutral-100 px-3 py-2 text-xs text-neutral-900">
              {error}
            </div>
          )}

          {!isEditing && mode === 'restock' ? (
            <>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                  Producto existente
                </label>
                <select
                  value={selectedExistingId}
                  onChange={(e) => handleSelectExisting(e.target.value)}
                  className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre} (Stock: {p.stock} · {formatMXN(p.precioMXN)})
                    </option>
                  ))}
                </select>
              </div>

              {selectedExisting && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                      Sumar unidades (+{selectedExisting.unidad})
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={addUnits}
                      onChange={(e) => setAddUnits(e.target.value)}
                      className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-mono font-bold text-neutral-950 focus:border-neutral-950 focus:outline-none"
                    />
                    <span className="text-[11px] text-neutral-500 mt-1 block">
                      Nuevo total: {selectedExisting.stock + (Number(addUnits) || 0)}
                    </span>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                      Precio venta (MXN)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={updatedPrice}
                      onChange={(e) => setUpdatedPrice(e.target.value)}
                      className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-mono font-bold text-neutral-950 focus:border-neutral-950 focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              <ImagePickerField
                label="Foto del producto (opcional)"
                value={imagenUrl}
                onChange={setImagenUrl}
                fallbackLabel={nombre || 'PR'}
              />

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                  Nombre del producto o porción
                </label>
                <input
                  type="text"
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  placeholder="Ej. Scoop Pre-entreno C4"
                  className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-neutral-700 mb-1.5">
                    <Barcode className="h-3.5 w-3.5 text-neutral-500" />
                    Código de barras
                  </label>
                  <input
                    type="text"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        e.stopPropagation();
                      }
                    }}
                    placeholder="Escanea aquí sin enviar..."
                    className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-mono text-neutral-950 focus:border-neutral-950 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                    SKU / Clave interna
                  </label>
                  <input
                    type="text"
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        e.stopPropagation();
                      }
                    }}
                    placeholder="Ej. PROT-WHEY-1"
                    className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-mono text-neutral-950 focus:border-neutral-950 focus:outline-none"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 flex items-center gap-3">
                <ProductCategoryBadge
                  category={categoria}
                  customImage={imagenUrl}
                  productName={nombre}
                  className="h-16 w-16 rounded-2xl shrink-0"
                  iconClassName="h-11 w-11"
                />
                <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">
                      Categoría (ícono automático)
                    </label>
                    <select
                      value={categoria}
                      onChange={(e) => setCategoria(e.target.value)}
                      className="w-full rounded-xl border border-neutral-300 bg-white px-2.5 py-2 text-xs font-semibold text-neutral-950 focus:border-neutral-950 focus:outline-none"
                    >
                      {PRODUCT_CATEGORY_OPTIONS.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">
                      Unidad
                    </label>
                    <input
                      type="text"
                      value={unidad}
                      onChange={(e) => setUnidad(e.target.value)}
                      placeholder="scoop / botella / pieza"
                      className="w-full rounded-xl border border-neutral-300 bg-white px-2.5 py-2 text-xs text-neutral-950 focus:border-neutral-950 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                    Precio venta
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={precioMXN}
                    onChange={(e) => setPrecioMXN(e.target.value)}
                    className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-mono font-semibold text-neutral-950 focus:border-neutral-950 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                    Costo (MXN)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={costoMXN}
                    onChange={(e) => setCostoMXN(e.target.value)}
                    placeholder="Opcional"
                    className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-mono font-semibold text-neutral-950 focus:border-neutral-950 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                    Stock actual
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={stock}
                    onChange={(e) => setStock(e.target.value)}
                    className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-mono font-semibold text-neutral-950 focus:border-neutral-950 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                    Alerta mín.
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={stockMinimo}
                    onChange={(e) => setStockMinimo(e.target.value)}
                    className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-mono font-semibold text-neutral-950 focus:border-neutral-950 focus:outline-none"
                  />
                </div>
              </div>

              {categoria === 'scoop' && (
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                    Scoops por envase (referencia)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={unidadesPorEnvase}
                    onChange={(e) => setUnidadesPorEnvase(e.target.value)}
                    className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-mono text-neutral-950 focus:border-neutral-950 focus:outline-none"
                  />
                </div>
              )}
            </>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-200">
            <div>
              {isEditing && onDeleteProduct && (
                <button
                  type="button"
                  disabled={isDeleting || isSubmitting}
                  onClick={handleDeleteClick}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer disabled:opacity-50 ${
                    confirmDelete
                      ? 'border-red-600 bg-red-600 text-white hover:bg-red-700'
                      : 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                  }`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {isDeleting
                    ? 'Eliminando...'
                    : confirmDelete
                    ? 'Confirmar eliminar'
                    : 'Eliminar'}
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                disabled={isSubmitting || isDeleting}
                onClick={onClose}
                className="rounded-xl border border-neutral-300 px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSubmitting || isDeleting}
                style={theme?.buttonStyle}
                className="rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50 hover:opacity-90 cursor-pointer"
              >
                {isSubmitting
                  ? 'Guardando...'
                  : !isEditing && mode === 'restock'
                  ? 'Actualizar stock y precio'
                  : isEditing
                  ? 'Guardar cambios'
                  : 'Crear producto'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
