using System;
using System.Collections.Generic;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Net;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace JsoRecepcion
{
    public class MainForm : Form
    {
        private readonly LocalCacheStore cache;
        private readonly SupabaseClient supabase;
        private readonly FingerprintService fingerprint;
        private readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 64 * 1024 * 1024 };

        private AppConfig config;
        private List<MemberRecord> members = new List<MemberRecord>();
        private List<CheckinRecord> checkins = new List<CheckinRecord>();
        private List<CashMovement> movements = new List<CashMovement>();
        private List<CashShiftCut> shifts = new List<CashShiftCut>();

        private SecondMonitorForm secondMonitor;
        private Timer syncTimer;
        private bool syncRunning;
        private string enrollingMemberId = "";

        // Palette
        private readonly Color BgDark = Color.FromArgb(15, 23, 42);
        private readonly Color CardDark = Color.FromArgb(30, 41, 59);
        private readonly Color InputDark = Color.FromArgb(17, 24, 39);
        private readonly Color BorderDark = Color.FromArgb(51, 65, 85);
        private readonly Color TextPrimary = Color.FromArgb(248, 250, 252);
        private readonly Color TextMuted = Color.FromArgb(148, 163, 184);
        private readonly Color AccentGreen = Color.FromArgb(16, 185, 129);
        private readonly Color AccentRed = Color.FromArgb(239, 68, 68);
        private readonly Color AccentAmber = Color.FromArgb(245, 158, 11);

        // Header controls
        private Label lblGymTitle;
        private Label lblReaderPill;
        private Label lblComPill;
        private Label lblCloudPill;
        private Button btnSyncNow;
        private Button btnSecondMonitor;

        // Tab 1: Acceso
        private Panel pnlHeroStatus;
        private PictureBox picMemberPhoto;
        private Label lblAccessBadge;
        private Label lblMemberHeroName;
        private Label lblMemberHeroMeta;
        private Button btnLinkUnknownFp;
        private TextBox txtQuickSearch;
        private ListBox lstQuickMatches;
        private Button btnManualCheckin;
        private Button btnOpenTurnstileHero;
        private DataGridView gridCheckins;
        private CheckBox chkAutoTurnstile;

        // Tab 2: Socios y Huella
        private TextBox txtMembersSearch;
        private DataGridView gridMembers;
        private Panel pnlEnrollBanner;
        private Label lblEnrollPrompt;
        private ProgressBar prgEnroll;
        private Button btnCancelEnroll;
        private Button btnRegisterFp;
        private Button btnNewMember;

        // Tab 3: Caja
        private ComboBox cmbMvType;
        private ComboBox cmbMvMethod;
        private TextBox txtMvConcept;
        private TextBox txtMvAmount;
        private TextBox txtMvOperator;
        private CheckBox chkPrintTicket;
        private TextBox txtShiftFondo;
        private TextBox txtShiftCounted;
        private Label lblShiftSummary;
        private DataGridView gridMovements;

        // Tab 4: Hardware
        private TextBox txtSupaUrl;
        private TextBox txtSupaKey;
        private TextBox txtGymSlug;
        private TextBox txtSyncSec;
        private ComboBox cmbComPorts;
        private TextBox txtBaudRate;
        private TextBox txtPulseMs;
        private ComboBox cmbSerialCmd;
        private ComboBox cmbPrinters;
        private ComboBox cmbPaperWidth;
        private Label lblSdkDiagnostics;

        public MainForm()
        {
            cache = new LocalCacheStore();
            config = cache.LoadConfig();
            supabase = new SupabaseClient(config);
            fingerprint = new FingerprintService();

            members = cache.LoadMembers();
            checkins = cache.LoadCheckins();
            movements = cache.LoadMovements();
            shifts = cache.LoadShifts();

            InitializeUi();
            WireEvents();
            LoadCachedStateIntoUi();
        }

        private void InitializeUi()
        {
            Text = "J$O / GymFlow OS — Recepción Nativa Windows";
            Size = new Size(1240, 780);
            MinimumSize = new Size(1024, 680);
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = BgDark;
            ForeColor = TextPrimary;
            Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);

            // Header Panel
            Panel header = new Panel();
            header.Dock = DockStyle.Top;
            header.Height = 68;
            header.BackColor = Color.FromArgb(9, 14, 26);
            header.Padding = new Padding(16, 10, 16, 10);

            lblGymTitle = new Label();
            lblGymTitle.Text = (config.gymName ?? "J$O GYM") + "  ·  Recepción Biométrica";
            lblGymTitle.Font = new Font("Segoe UI", 13.5f, FontStyle.Bold);
            lblGymTitle.ForeColor = TextPrimary;
            lblGymTitle.Location = new Point(16, 10);
            lblGymTitle.Size = new Size(420, 26);

            Label lblSub = new Label();
            lblSub.Text = "Modo Nativo Windows (.NET + DigitalPersona + Serial COM + Supabase HTTPS)";
            lblSub.Font = new Font("Segoe UI", 8.5f, FontStyle.Regular);
            lblSub.ForeColor = TextMuted;
            lblSub.Location = new Point(16, 38);
            lblSub.Size = new Size(460, 18);

            lblReaderPill = CreatePill("Lector: Iniciando...", CardDark, TextMuted);
            lblReaderPill.Location = new Point(490, 18);
            lblReaderPill.Size = new Size(210, 30);

            lblComPill = CreatePill("Torniquete: " + config.comPort, CardDark, AccentGreen);
            lblComPill.Location = new Point(708, 18);
            lblComPill.Size = new Size(135, 30);

            lblCloudPill = CreatePill("Nube: Cargando...", CardDark, TextMuted);
            lblCloudPill.Location = new Point(850, 18);
            lblCloudPill.Size = new Size(155, 30);

            btnSyncNow = CreateButton("Sincronizar", CardDark, TextPrimary);
            btnSyncNow.Location = new Point(1014, 17);
            btnSyncNow.Size = new Size(92, 32);
            btnSyncNow.Anchor = AnchorStyles.Top | AnchorStyles.Right;

            btnSecondMonitor = CreateButton("2do Monitor", AccentGreen, Color.Black);
            btnSecondMonitor.Location = new Point(1112, 17);
            btnSecondMonitor.Size = new Size(102, 32);
            btnSecondMonitor.Anchor = AnchorStyles.Top | AnchorStyles.Right;

            header.Controls.Add(lblGymTitle);
            header.Controls.Add(lblSub);
            header.Controls.Add(lblReaderPill);
            header.Controls.Add(lblComPill);
            header.Controls.Add(lblCloudPill);
            header.Controls.Add(btnSyncNow);
            header.Controls.Add(btnSecondMonitor);

            // Tabs
            TabControl tabs = new TabControl();
            tabs.Dock = DockStyle.Fill;
            tabs.Font = new Font("Segoe UI", 10f, FontStyle.Bold);
            tabs.Padding = new Point(14, 6);

            TabPage tabAccess = new TabPage("  Acceso / Check-in en vivo  ");
            tabAccess.BackColor = BgDark;
            BuildAccessTab(tabAccess);

            TabPage tabMembers = new TabPage("  Socios y Huella (4 toques)  ");
            tabMembers.BackColor = BgDark;
            BuildMembersTab(tabMembers);

            TabPage tabCash = new TabPage("  Caja / Corte de Turno  ");
            tabCash.BackColor = BgDark;
            BuildCashTab(tabCash);

            TabPage tabHardware = new TabPage("  Configuración de Hardware  ");
            tabHardware.BackColor = BgDark;
            BuildHardwareTab(tabHardware);

            tabs.TabPages.Add(tabAccess);
            tabs.TabPages.Add(tabMembers);
            tabs.TabPages.Add(tabCash);
            tabs.TabPages.Add(tabHardware);

            Controls.Add(tabs);
            Controls.Add(header);
        }

        private void BuildAccessTab(TabPage page)
        {
            Panel leftCol = new Panel();
            leftCol.Location = new Point(16, 16);
            leftCol.Size = new Size(650, 620);
            leftCol.Anchor = AnchorStyles.Top | AnchorStyles.Bottom | AnchorStyles.Left;

            // Hero card
            pnlHeroStatus = new Panel();
            pnlHeroStatus.Location = new Point(0, 0);
            pnlHeroStatus.Size = new Size(645, 290);
            pnlHeroStatus.BackColor = CardDark;
            pnlHeroStatus.BorderStyle = BorderStyle.FixedSingle;

            picMemberPhoto = new PictureBox();
            picMemberPhoto.Location = new Point(18, 22);
            picMemberPhoto.Size = new Size(145, 145);
            picMemberPhoto.BackColor = InputDark;
            picMemberPhoto.SizeMode = PictureBoxSizeMode.Zoom;
            picMemberPhoto.BorderStyle = BorderStyle.FixedSingle;

            lblAccessBadge = new Label();
            lblAccessBadge.Text = "ESPERANDO HUELLA EN U.ARE.U 4500";
            lblAccessBadge.Font = new Font("Segoe UI", 13f, FontStyle.Bold);
            lblAccessBadge.BackColor = Color.FromArgb(51, 65, 85);
            lblAccessBadge.ForeColor = TextPrimary;
            lblAccessBadge.TextAlign = ContentAlignment.MiddleLeft;
            lblAccessBadge.Padding = new Padding(10, 0, 10, 0);
            lblAccessBadge.Location = new Point(180, 22);
            lblAccessBadge.Size = new Size(445, 42);

            lblMemberHeroName = new Label();
            lblMemberHeroName.Text = "Coloca el dedo en el lector";
            lblMemberHeroName.Font = new Font("Segoe UI", 20f, FontStyle.Bold);
            lblMemberHeroName.ForeColor = TextPrimary;
            lblMemberHeroName.Location = new Point(180, 74);
            lblMemberHeroName.Size = new Size(445, 38);

            lblMemberHeroMeta = new Label();
            lblMemberHeroMeta.Text = "La identificación 1:N se ejecuta en milisegundos sin abrir navegador.";
            lblMemberHeroMeta.Font = new Font("Segoe UI", 10.5f, FontStyle.Regular);
            lblMemberHeroMeta.ForeColor = TextMuted;
            lblMemberHeroMeta.Location = new Point(180, 118);
            lblMemberHeroMeta.Size = new Size(445, 68);

            btnLinkUnknownFp = CreateButton("Vincular esta huella a un socio", AccentAmber, Color.Black);
            btnLinkUnknownFp.Location = new Point(180, 196);
            btnLinkUnknownFp.Size = new Size(270, 38);
            btnLinkUnknownFp.Visible = false;
            btnLinkUnknownFp.Click += delegate { PromptLinkUnknownFingerprint(); };

            btnOpenTurnstileHero = CreateButton("Abrir Torniquete (" + config.comPort + ")", AccentGreen, Color.Black);
            btnOpenTurnstileHero.Location = new Point(18, 228);
            btnOpenTurnstileHero.Size = new Size(260, 42);
            btnOpenTurnstileHero.Click += delegate { TriggerOpenTurnstile(true); };

            chkAutoTurnstile = new CheckBox();
            chkAutoTurnstile.Text = "Abrir torniquete automático en acceso válido";
            chkAutoTurnstile.Checked = true;
            chkAutoTurnstile.ForeColor = TextPrimary;
            chkAutoTurnstile.Font = new Font("Segoe UI", 9f, FontStyle.Regular);
            chkAutoTurnstile.Location = new Point(292, 238);
            chkAutoTurnstile.Size = new Size(330, 24);

            pnlHeroStatus.Controls.Add(picMemberPhoto);
            pnlHeroStatus.Controls.Add(lblAccessBadge);
            pnlHeroStatus.Controls.Add(lblMemberHeroName);
            pnlHeroStatus.Controls.Add(lblMemberHeroMeta);
            pnlHeroStatus.Controls.Add(btnLinkUnknownFp);
            pnlHeroStatus.Controls.Add(btnOpenTurnstileHero);
            pnlHeroStatus.Controls.Add(chkAutoTurnstile);

            // Manual Checkin box
            Panel manualBox = new Panel();
            manualBox.Location = new Point(0, 304);
            manualBox.Size = new Size(645, 295);
            manualBox.BackColor = CardDark;
            manualBox.BorderStyle = BorderStyle.FixedSingle;

            Label lblManualTitle = new Label();
            lblManualTitle.Text = "Check-in Manual / Búsqueda Rápida de Socio";
            lblManualTitle.Font = new Font("Segoe UI", 11f, FontStyle.Bold);
            lblManualTitle.Location = new Point(16, 12);
            lblManualTitle.Size = new Size(420, 24);

            txtQuickSearch = new TextBox();
            txtQuickSearch.Location = new Point(16, 44);
            txtQuickSearch.Size = new Size(430, 28);
            txtQuickSearch.BackColor = InputDark;
            txtQuickSearch.ForeColor = TextPrimary;
            txtQuickSearch.BorderStyle = BorderStyle.FixedSingle;
            txtQuickSearch.TextChanged += delegate { RefreshQuickSearch(); };

            btnManualCheckin = CreateButton("Dar Acceso", AccentGreen, Color.Black);
            btnManualCheckin.Location = new Point(458, 42);
            btnManualCheckin.Size = new Size(165, 30);
            btnManualCheckin.Click += delegate { HandleManualSelectedCheckin(); };

            lstQuickMatches = new ListBox();
            lstQuickMatches.Location = new Point(16, 82);
            lstQuickMatches.Size = new Size(607, 195);
            lstQuickMatches.BackColor = InputDark;
            lstQuickMatches.ForeColor = TextPrimary;
            lstQuickMatches.BorderStyle = BorderStyle.FixedSingle;
            lstQuickMatches.Font = new Font("Segoe UI", 10f, FontStyle.Regular);
            lstQuickMatches.DoubleClick += delegate { HandleManualSelectedCheckin(); };

            manualBox.Controls.Add(lblManualTitle);
            manualBox.Controls.Add(txtQuickSearch);
            manualBox.Controls.Add(btnManualCheckin);
            manualBox.Controls.Add(lstQuickMatches);

            leftCol.Controls.Add(pnlHeroStatus);
            leftCol.Controls.Add(manualBox);

            // Right column: Checkins Log
            Panel rightCol = new Panel();
            rightCol.Location = new Point(676, 16);
            rightCol.Size = new Size(525, 599);
            rightCol.Anchor = AnchorStyles.Top | AnchorStyles.Bottom | AnchorStyles.Left | AnchorStyles.Right;
            rightCol.BackColor = CardDark;
            rightCol.BorderStyle = BorderStyle.FixedSingle;

            Label lblLogTitle = new Label();
            lblLogTitle.Text = "Bitácora de Accesos en Vivo";
            lblLogTitle.Font = new Font("Segoe UI", 11f, FontStyle.Bold);
            lblLogTitle.Location = new Point(14, 12);
            lblLogTitle.Size = new Size(340, 24);

            gridCheckins = CreateDarkGrid();
            gridCheckins.Location = new Point(14, 44);
            gridCheckins.Size = new Size(495, 540);
            gridCheckins.Anchor = AnchorStyles.Top | AnchorStyles.Bottom | AnchorStyles.Left | AnchorStyles.Right;
            gridCheckins.Columns.Add("Hora", "Hora");
            gridCheckins.Columns.Add("Socio", "Socio");
            gridCheckins.Columns.Add("Metodo", "Método");
            gridCheckins.Columns.Add("Estado", "Estado");

            rightCol.Controls.Add(lblLogTitle);
            rightCol.Controls.Add(gridCheckins);

            page.Controls.Add(leftCol);
            page.Controls.Add(rightCol);
        }

        private void BuildMembersTab(TabPage page)
        {
            Panel topActions = new Panel();
            topActions.Dock = DockStyle.Top;
            topActions.Height = 62;
            topActions.Padding = new Padding(16, 12, 16, 10);

            Label lblSearch = new Label();
            lblSearch.Text = "Buscar socio:";
            lblSearch.Location = new Point(16, 20);
            lblSearch.Size = new Size(92, 22);

            txtMembersSearch = new TextBox();
            txtMembersSearch.Location = new Point(112, 17);
            txtMembersSearch.Size = new Size(340, 28);
            txtMembersSearch.BackColor = InputDark;
            txtMembersSearch.ForeColor = TextPrimary;
            txtMembersSearch.BorderStyle = BorderStyle.FixedSingle;
            txtMembersSearch.TextChanged += delegate { PopulateMembersGrid(); };

            btnRegisterFp = CreateButton("Registrar Huella (4 toques)", AccentGreen, Color.Black);
            btnRegisterFp.Location = new Point(468, 15);
            btnRegisterFp.Size = new Size(230, 34);
            btnRegisterFp.Click += delegate { StartEnrollmentForSelectedGridMember(); };

            btnNewMember = CreateButton("+ Nuevo Socio", CardDark, TextPrimary);
            btnNewMember.Location = new Point(708, 15);
            btnNewMember.Size = new Size(140, 34);
            btnNewMember.Click += delegate { ShowCreateMemberDialog(); };

            topActions.Controls.Add(lblSearch);
            topActions.Controls.Add(txtMembersSearch);
            topActions.Controls.Add(btnRegisterFp);
            topActions.Controls.Add(btnNewMember);

            // Enrollment progress banner
            pnlEnrollBanner = new Panel();
            pnlEnrollBanner.Dock = DockStyle.Top;
            pnlEnrollBanner.Height = 66;
            pnlEnrollBanner.BackColor = Color.FromArgb(6, 78, 59);
            pnlEnrollBanner.Visible = false;
            pnlEnrollBanner.Padding = new Padding(16, 10, 16, 10);

            lblEnrollPrompt = new Label();
            lblEnrollPrompt.Text = "Coloca el dedo 4 veces en el lector U.are.U 4500...";
            lblEnrollPrompt.Font = new Font("Segoe UI", 11f, FontStyle.Bold);
            lblEnrollPrompt.ForeColor = Color.White;
            lblEnrollPrompt.Location = new Point(16, 10);
            lblEnrollPrompt.Size = new Size(760, 24);

            prgEnroll = new ProgressBar();
            prgEnroll.Location = new Point(16, 38);
            prgEnroll.Size = new Size(760, 16);
            prgEnroll.Minimum = 0;
            prgEnroll.Maximum = 4;

            btnCancelEnroll = CreateButton("Cancelar", AccentRed, Color.White);
            btnCancelEnroll.Location = new Point(800, 16);
            btnCancelEnroll.Size = new Size(110, 34);
            btnCancelEnroll.Click += delegate
            {
                fingerprint.CancelEnrollment();
                enrollingMemberId = "";
                pnlEnrollBanner.Visible = false;
            };

            pnlEnrollBanner.Controls.Add(lblEnrollPrompt);
            pnlEnrollBanner.Controls.Add(prgEnroll);
            pnlEnrollBanner.Controls.Add(btnCancelEnroll);

            gridMembers = CreateDarkGrid();
            gridMembers.Dock = DockStyle.Fill;
            gridMembers.Columns.Add("Id", "ID");
            gridMembers.Columns.Add("Nombre", "Nombre completo");
            gridMembers.Columns.Add("Telefono", "Teléfono");
            gridMembers.Columns.Add("Plan", "Plan");
            gridMembers.Columns.Add("Estado", "Estado");
            gridMembers.Columns.Add("Vencimiento", "Vencimiento");
            gridMembers.Columns.Add("Huella", "Huella DigitalPersona");

            page.Controls.Add(gridMembers);
            page.Controls.Add(pnlEnrollBanner);
            page.Controls.Add(topActions);
        }

        private void BuildCashTab(TabPage page)
        {
            Panel topForm = new Panel();
            topForm.Dock = DockStyle.Top;
            topForm.Height = 148;
            topForm.BackColor = CardDark;
            topForm.Padding = new Padding(16);

            Label lblCashTitle = new Label();
            lblCashTitle.Text = "Movimientos de Caja y Corte de Turno";
            lblCashTitle.Font = new Font("Segoe UI", 11.5f, FontStyle.Bold);
            lblCashTitle.Location = new Point(16, 10);
            lblCashTitle.Size = new Size(400, 24);

            cmbMvType = new ComboBox();
            cmbMvType.DropDownStyle = ComboBoxStyle.DropDownList;
            cmbMvType.Items.AddRange(new object[] { "ingreso", "gasto" });
            cmbMvType.SelectedIndex = 0;
            cmbMvType.Location = new Point(16, 44);
            cmbMvType.Size = new Size(105, 28);

            txtMvConcept = CreateDarkTextBox("Mensualidad / Venta mostrador", new Point(130, 44), 260);

            cmbMvMethod = new ComboBox();
            cmbMvMethod.DropDownStyle = ComboBoxStyle.DropDownList;
            cmbMvMethod.Items.AddRange(new object[] { "Efectivo", "Tarjeta", "Transferencia" });
            cmbMvMethod.SelectedIndex = 0;
            cmbMvMethod.Location = new Point(400, 44);
            cmbMvMethod.Size = new Size(130, 28);

            txtMvAmount = CreateDarkTextBox("750", new Point(540, 44), 95);
            txtMvOperator = CreateDarkTextBox("Recepción", new Point(645, 44), 130);

            chkPrintTicket = new CheckBox();
            chkPrintTicket.Text = "Imprimir ticket";
            chkPrintTicket.Checked = true;
            chkPrintTicket.ForeColor = TextPrimary;
            chkPrintTicket.Location = new Point(788, 46);
            chkPrintTicket.Size = new Size(125, 24);

            Button btnAddMv = CreateButton("Registrar Movimiento", AccentGreen, Color.Black);
            btnAddMv.Location = new Point(925, 41);
            btnAddMv.Size = new Size(185, 32);
            btnAddMv.Click += delegate { HandleAddMovement(); };

            // Shift cut row
            Label lblFondo = new Label();
            lblFondo.Text = "Fondo inicial $:";
            lblFondo.Location = new Point(16, 98);
            lblFondo.Size = new Size(105, 22);
            txtShiftFondo = CreateDarkTextBox("500", new Point(125, 95), 90);

            Label lblCounted = new Label();
            lblCounted.Text = "Efectivo contado $:";
            lblCounted.Location = new Point(230, 98);
            lblCounted.Size = new Size(128, 22);
            txtShiftCounted = CreateDarkTextBox("0", new Point(362, 95), 95);

            lblShiftSummary = new Label();
            lblShiftSummary.Text = "Ingresos hoy: $0.00 | Egresos: $0.00 | Neto: $0.00";
            lblShiftSummary.ForeColor = AccentGreen;
            lblShiftSummary.Font = new Font("Segoe UI", 9.5f, FontStyle.Bold);
            lblShiftSummary.Location = new Point(475, 98);
            lblShiftSummary.Size = new Size(435, 24);

            Button btnCloseCut = CreateButton("Cerrar Corte de Turno", AccentAmber, Color.Black);
            btnCloseCut.Location = new Point(925, 91);
            btnCloseCut.Size = new Size(185, 34);
            btnCloseCut.Click += delegate { HandleCloseShiftCut(); };

            topForm.Controls.Add(lblCashTitle);
            topForm.Controls.Add(cmbMvType);
            topForm.Controls.Add(txtMvConcept);
            topForm.Controls.Add(cmbMvMethod);
            topForm.Controls.Add(txtMvAmount);
            topForm.Controls.Add(txtMvOperator);
            topForm.Controls.Add(chkPrintTicket);
            topForm.Controls.Add(btnAddMv);
            topForm.Controls.Add(lblFondo);
            topForm.Controls.Add(txtShiftFondo);
            topForm.Controls.Add(lblCounted);
            topForm.Controls.Add(txtShiftCounted);
            topForm.Controls.Add(lblShiftSummary);
            topForm.Controls.Add(btnCloseCut);

            gridMovements = CreateDarkGrid();
            gridMovements.Dock = DockStyle.Fill;
            gridMovements.Columns.Add("Fecha", "Fecha");
            gridMovements.Columns.Add("Hora", "Hora");
            gridMovements.Columns.Add("Tipo", "Tipo");
            gridMovements.Columns.Add("Concepto", "Concepto");
            gridMovements.Columns.Add("Metodo", "Método");
            gridMovements.Columns.Add("Monto", "Monto MXN");
            gridMovements.Columns.Add("Operador", "Operador");

            page.Controls.Add(gridMovements);
            page.Controls.Add(topForm);
        }

        private void BuildHardwareTab(TabPage page)
        {
            Panel panel = new Panel();
            panel.Dock = DockStyle.Fill;
            panel.Padding = new Padding(24);
            panel.AutoScroll = true;

            int y = 18;
            Label lblTitle = new Label();
            lblTitle.Text = "Configuración Directa de Hardware y Supabase";
            lblTitle.Font = new Font("Segoe UI", 14f, FontStyle.Bold);
            lblTitle.Location = new Point(20, y);
            lblTitle.Size = new Size(560, 28);
            panel.Controls.Add(lblTitle);
            y += 42;

            panel.Controls.Add(MakeFieldLabel("Supabase URL:", 20, y));
            txtSupaUrl = CreateDarkTextBox(config.supabaseUrl, new Point(210, y - 3), 460);
            panel.Controls.Add(txtSupaUrl);
            y += 38;

            panel.Controls.Add(MakeFieldLabel("Supabase Anon Key:", 20, y));
            txtSupaKey = CreateDarkTextBox(config.supabaseAnonKey, new Point(210, y - 3), 460);
            panel.Controls.Add(txtSupaKey);
            y += 38;

            panel.Controls.Add(MakeFieldLabel("Slug o gym_id:", 20, y));
            txtGymSlug = CreateDarkTextBox(string.IsNullOrWhiteSpace(config.gymSlug) ? config.gymId : config.gymSlug, new Point(210, y - 3), 260);
            Button btnConnectGym = CreateButton("Conectar Gimnasio", AccentGreen, Color.Black);
            btnConnectGym.Location = new Point(485, y - 5);
            btnConnectGym.Size = new Size(185, 32);
            btnConnectGym.Click += delegate { ConnectGymBySlugAsync(); };
            panel.Controls.Add(txtGymSlug);
            panel.Controls.Add(btnConnectGym);
            y += 42;

            panel.Controls.Add(MakeFieldLabel("Sync cada (seg):", 20, y));
            txtSyncSec = CreateDarkTextBox(config.syncIntervalSeconds.ToString(CultureInfo.InvariantCulture), new Point(210, y - 3), 90);
            panel.Controls.Add(txtSyncSec);
            y += 46;

            // Torniquete COM
            panel.Controls.Add(MakeFieldLabel("Puerto COM Torniquete:", 20, y));
            cmbComPorts = new ComboBox();
            cmbComPorts.Location = new Point(210, y - 3);
            cmbComPorts.Size = new Size(160, 28);
            RefreshComPortsCombo();

            Button btnRefreshCom = CreateButton("Detectar COMs", CardDark, TextPrimary);
            btnRefreshCom.Location = new Point(380, y - 5);
            btnRefreshCom.Size = new Size(130, 30);
            btnRefreshCom.Click += delegate { RefreshComPortsCombo(); };

            Button btnTestCom = CreateButton("Probar Torniquete", AccentGreen, Color.Black);
            btnTestCom.Location = new Point(520, y - 5);
            btnTestCom.Size = new Size(150, 30);
            btnTestCom.Click += delegate { TriggerOpenTurnstile(true); };

            panel.Controls.Add(cmbComPorts);
            panel.Controls.Add(btnRefreshCom);
            panel.Controls.Add(btnTestCom);
            y += 40;

            panel.Controls.Add(MakeFieldLabel("Baudios / Pulso ms:", 20, y));
            txtBaudRate = CreateDarkTextBox(config.baudRate.ToString(CultureInfo.InvariantCulture), new Point(210, y - 3), 90);
            txtPulseMs = CreateDarkTextBox(config.pulseMs.ToString(CultureInfo.InvariantCulture), new Point(310, y - 3), 80);
            cmbSerialCmd = new ComboBox();
            cmbSerialCmd.DropDownStyle = ComboBoxStyle.DropDownList;
            cmbSerialCmd.Items.AddRange(new object[] { "OPEN", "BYTE_01", "RELAY_HEX" });
            cmbSerialCmd.SelectedItem = string.IsNullOrWhiteSpace(config.serialCommand) ? "OPEN" : config.serialCommand;
            cmbSerialCmd.Location = new Point(400, y - 3);
            cmbSerialCmd.Size = new Size(110, 28);
            panel.Controls.Add(txtBaudRate);
            panel.Controls.Add(txtPulseMs);
            panel.Controls.Add(cmbSerialCmd);
            y += 42;

            // Impresora
            panel.Controls.Add(MakeFieldLabel("Impresora Térmica:", 20, y));
            cmbPrinters = new ComboBox();
            cmbPrinters.Location = new Point(210, y - 3);
            cmbPrinters.Size = new Size(290, 28);
            RefreshPrintersCombo();

            cmbPaperWidth = new ComboBox();
            cmbPaperWidth.DropDownStyle = ComboBoxStyle.DropDownList;
            cmbPaperWidth.Items.AddRange(new object[] { "58mm", "80mm" });
            cmbPaperWidth.SelectedItem = config.paperWidth == "80mm" ? "80mm" : "58mm";
            cmbPaperWidth.Location = new Point(510, y - 3);
            cmbPaperWidth.Size = new Size(70, 28);

            Button btnTestPrint = CreateButton("Ticket Prueba", CardDark, TextPrimary);
            btnTestPrint.Location = new Point(588, y - 5);
            btnTestPrint.Size = new Size(115, 30);
            btnTestPrint.Click += delegate
            {
                CashMovement sample = new CashMovement();
                sample.concepto = "Ticket de Prueba Hardware";
                sample.monto_mxn = 0m;
                string msg = TicketPrinterService.PrintMovementTicket(BuildConfigFromInputs(), sample);
                MessageBox.Show(msg, "Impresora Térmica", MessageBoxButtons.OK, MessageBoxIcon.Information);
            };
            panel.Controls.Add(cmbPrinters);
            panel.Controls.Add(cmbPaperWidth);
            panel.Controls.Add(btnTestPrint);
            y += 46;

            lblSdkDiagnostics = new Label();
            lblSdkDiagnostics.Text = "SDK DigitalPersona: " + (string.IsNullOrEmpty(Program.ResolvedDigitalPersonaDir) ? "Buscando DLLs..." : Program.ResolvedDigitalPersonaDir);
            lblSdkDiagnostics.ForeColor = TextMuted;
            lblSdkDiagnostics.Location = new Point(20, y);
            lblSdkDiagnostics.Size = new Size(680, 24);
            panel.Controls.Add(lblSdkDiagnostics);
            y += 34;

            Button btnRestartReader = CreateButton("Reiniciar Lector U.are.U 4500", CardDark, TextPrimary);
            btnRestartReader.Location = new Point(20, y);
            btnRestartReader.Size = new Size(235, 36);
            btnRestartReader.Click += delegate
            {
                bool ok = fingerprint.StartContinuousCapture();
                UpdateReaderPill(fingerprint.LastStatusMessage, ok);
            };

            Button btnSaveSettings = CreateButton("Guardar Configuración", AccentGreen, Color.Black);
            btnSaveSettings.Location = new Point(270, y);
            btnSaveSettings.Size = new Size(210, 36);
            btnSaveSettings.Click += delegate { SaveSettingsFromUi(); };

            panel.Controls.Add(btnRestartReader);
            panel.Controls.Add(btnSaveSettings);

            page.Controls.Add(panel);
        }

        private void WireEvents()
        {
            Load += delegate
            {
                fingerprint.SetMembersPool(members);
                bool started = fingerprint.StartContinuousCapture();
                UpdateReaderPill(fingerprint.LastStatusMessage, started);
                SyncNowAsync();
            };

            FormClosing += delegate
            {
                if (syncTimer != null) syncTimer.Stop();
                fingerprint.Dispose();
                if (secondMonitor != null && !secondMonitor.IsDisposed) secondMonitor.Close();
            };

            btnSyncNow.Click += delegate { SyncNowAsync(); };
            btnSecondMonitor.Click += delegate { ToggleSecondMonitor(); };

            fingerprint.ReaderStatusChanged += delegate(object s, string msg)
            {
                if (IsDisposed) return;
                BeginInvoke(new Action(delegate
                {
                    UpdateReaderPill(msg, fingerprint.IsReaderConnected);
                }));
            };

            fingerprint.MemberIdentified += delegate(object s, FingerprintIdentifyEventArgs e)
            {
                if (IsDisposed) return;
                BeginInvoke(new Action(delegate { HandleMemberCheckin(e.Member, "fingerprint", true); }));
            };

            fingerprint.UnknownFingerprintDetected += delegate(object s, FingerprintIdentifyEventArgs e)
            {
                if (IsDisposed) return;
                BeginInvoke(new Action(delegate { HandleUnknownFingerprint(); }));
            };

            fingerprint.EnrollmentProgress += delegate(object s, EnrollmentProgressEventArgs e)
            {
                if (IsDisposed) return;
                BeginInvoke(new Action(delegate { HandleEnrollmentProgress(e); }));
            };

            syncTimer = new Timer();
            syncTimer.Interval = Math.Max(5000, config.syncIntervalSeconds * 1000);
            syncTimer.Tick += delegate { SyncNowAsync(); };
            syncTimer.Start();
        }

        private void LoadCachedStateIntoUi()
        {
            RefreshQuickSearch();
            PopulateMembersGrid();
            PopulateCheckinsGrid();
            PopulateMovementsGrid();
        }

        private async void SyncNowAsync()
        {
            if (syncRunning) return;
            syncRunning = true;
            try
            {
                await FlushPendingQueueAsync();

                SupabaseResult<List<MemberRecord>> res = await supabase.FetchMembersAsync(config.gymId);
                if (res.Ok && res.Data != null)
                {
                    members = res.Data;
                    cache.SaveMembers(members);
                    fingerprint.SetMembersPool(members);
                    PopulateMembersGrid();
                    RefreshQuickSearch();

                    int queueCount = cache.LoadQueue().Count;
                    lblCloudPill.Text = queueCount > 0
                        ? "Nube: " + members.Count + " (Cola: " + queueCount + ")"
                        : "Nube: " + members.Count + " socios";
                    lblCloudPill.ForeColor = AccentGreen;
                }
                else
                {
                    lblCloudPill.Text = "Offline (" + members.Count + " en caché)";
                    lblCloudPill.ForeColor = AccentAmber;
                }
            }
            catch
            {
                lblCloudPill.Text = "Offline (" + members.Count + " caché)";
                lblCloudPill.ForeColor = AccentAmber;
            }
            finally
            {
                syncRunning = false;
            }
        }

        private async Task FlushPendingQueueAsync()
        {
            List<PendingQueueItem> queue = cache.LoadQueue();
            if (queue.Count == 0) return;
            List<PendingQueueItem> remaining = new List<PendingQueueItem>();

            for (int i = 0; i < queue.Count; i++)
            {
                PendingQueueItem item = queue[i];
                bool ok = false;
                try
                {
                    if (item.kind == "checkin")
                    {
                        CheckinRecord chk = json.Deserialize<CheckinRecord>(item.jsonPayload);
                        MemberRecord m = members.Find(delegate(MemberRecord x) { return x.id == chk.member_id; });
                        SupabaseResult<bool> r = await supabase.InsertCheckinAsync(chk, m);
                        ok = r.Ok;
                    }
                    else if (item.kind == "fingerprint")
                    {
                        Dictionary<string, string> p = json.Deserialize<Dictionary<string, string>>(item.jsonPayload);
                        SupabaseResult<bool> r = await supabase.SaveMemberFingerprintAsync(p["memberId"], p["gymId"], p["template"]);
                        ok = r.Ok;
                    }
                    else if (item.kind == "member")
                    {
                        MemberRecord m = json.Deserialize<MemberRecord>(item.jsonPayload);
                        SupabaseResult<bool> r = await supabase.UpsertMemberAsync(m);
                        ok = r.Ok;
                    }
                    else if (item.kind == "movement")
                    {
                        CashMovement mv = json.Deserialize<CashMovement>(item.jsonPayload);
                        SupabaseResult<bool> r = await supabase.UpsertMovementAsync(mv);
                        ok = r.Ok;
                    }
                    else if (item.kind == "shift")
                    {
                        CashShiftCut cut = json.Deserialize<CashShiftCut>(item.jsonPayload);
                        SupabaseResult<bool> r = await supabase.UpsertShiftCutAsync(cut);
                        ok = r.Ok;
                    }
                }
                catch
                {
                    ok = false;
                }
                if (!ok) remaining.Add(item);
            }
            cache.SaveQueue(remaining);
        }

        private async void HandleMemberCheckin(MemberRecord member, string method, bool fromReader)
        {
            if (member == null) return;
            bool allowed = member.IsAccessAllowed();
            int days = member.GetDaysRemaining();

            btnLinkUnknownFp.Visible = false;
            lblAccessBadge.BackColor = allowed ? AccentGreen : AccentRed;
            lblAccessBadge.ForeColor = allowed ? Color.Black : Color.White;
            lblAccessBadge.Text = allowed
                ? "ACCESO PERMITIDO · MEMBRESÍA ACTIVA"
                : "ACCESO DENEGADO · MEMBRESÍA VENCIDA";

            lblMemberHeroName.Text = member.name;
            lblMemberHeroMeta.Text =
                "Plan: " + (member.plan ?? "Mensualidad")
                + "\nVencimiento: " + member.GetExpiryLabel()
                + "  |  " + (days >= 0 ? days + " días restantes" : Math.Abs(days) + " días vencido")
                + "  |  Racha: " + (member.streak + (allowed ? 1 : 0));

            LoadHeroPhotoAsync(member.photo_url);

            if (secondMonitor != null && !secondMonitor.IsDisposed)
            {
                secondMonitor.ShowCheckin(member, allowed, allowed ? "Bienvenido" : "Renueva tu membresía en recepción.");
            }

            if (allowed && chkAutoTurnstile.Checked)
            {
                TriggerOpenTurnstile(false);
            }

            CheckinRecord chk = new CheckinRecord();
            chk.id = Guid.NewGuid().ToString();
            chk.member_id = member.id;
            chk.member_name = member.name;
            chk.gym_id = string.IsNullOrWhiteSpace(member.gym_id) ? config.gymId : member.gym_id;
            chk.method = method;
            chk.allowed = allowed;
            chk.created_at = DateTime.UtcNow.ToString("o");

            if (allowed)
            {
                member.streak += 1;
                member.last_checkin = chk.created_at;
                cache.SaveMembers(members);
            }

            checkins.Insert(0, chk);
            if (checkins.Count > 250) checkins.RemoveRange(250, checkins.Count - 250);
            cache.SaveCheckins(checkins);
            PopulateCheckinsGrid();

            if (allowed)
            {
                SupabaseResult<bool> res = await supabase.InsertCheckinAsync(chk, member);
                if (!res.Ok)
                {
                    cache.Enqueue("checkin", json.Serialize(chk));
                }
            }
        }

        private void HandleUnknownFingerprint()
        {
            lblAccessBadge.BackColor = AccentAmber;
            lblAccessBadge.ForeColor = Color.Black;
            lblAccessBadge.Text = "HUELLA NO REGISTRADA";
            lblMemberHeroName.Text = "Huella no registrada";
            lblMemberHeroMeta.Text = "Esta huella no coincide con ningún socio activo. Haz clic abajo para vincularla (4 toques).";
            picMemberPhoto.Image = null;
            btnLinkUnknownFp.Visible = true;

            if (secondMonitor != null && !secondMonitor.IsDisposed)
            {
                secondMonitor.ShowCheckin(null, false, "Acércate a recepción para registrar tu huella.");
            }
        }

        private void TriggerOpenTurnstile(bool showFeedbackDialog)
        {
            string port = config.comPort;
            int baud = config.baudRate;
            int pulse = config.pulseMs;
            string cmd = config.serialCommand;

            System.Threading.ThreadPool.QueueUserWorkItem(delegate
            {
                SerialPulseResult res = TurnstileSerialService.OpenTurnstile(port, baud, pulse, cmd);
                if (IsDisposed) return;
                BeginInvoke(new Action(delegate
                {
                    lblComPill.Text = res.Ok ? "Torniquete: " + res.PortName + " ✓" : res.Message;
                    lblComPill.ForeColor = res.Ok ? AccentGreen : AccentRed;
                    if (showFeedbackDialog)
                    {
                        MessageBox.Show(res.Message, "Torniquete Serial", MessageBoxButtons.OK, res.Ok ? MessageBoxIcon.Information : MessageBoxIcon.Warning);
                    }
                }));
            });
        }

        private void StartEnrollmentForSelectedGridMember()
        {
            if (gridMembers.SelectedRows.Count == 0)
            {
                MessageBox.Show("Selecciona un socio de la lista primero.", "Registrar Huella", MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }
            string id = Convert.ToString(gridMembers.SelectedRows[0].Cells[0].Value);
            MemberRecord member = members.Find(delegate(MemberRecord m) { return m.id == id; });
            if (member == null) return;
            BeginEnrollmentForMember(member);
        }

        private void BeginEnrollmentForMember(MemberRecord member)
        {
            if (member == null) return;
            enrollingMemberId = member.id;
            pnlEnrollBanner.Visible = true;
            prgEnroll.Value = 0;
            lblEnrollPrompt.Text = "Enrolando a " + member.name + " · Coloca el dedo 4 veces en el lector U.are.U 4500 (0/4)";
            fingerprint.BeginEnrollment();
        }

        private async void HandleEnrollmentProgress(EnrollmentProgressEventArgs e)
        {
            prgEnroll.Value = Math.Max(0, Math.Min(4, e.CompletedTouches));
            lblEnrollPrompt.Text = e.Message;

            if (!e.Finished || string.IsNullOrWhiteSpace(e.TemplateBase64)) return;

            string targetId = enrollingMemberId;
            enrollingMemberId = "";
            pnlEnrollBanner.Visible = false;

            MemberRecord member = members.Find(delegate(MemberRecord m) { return m.id == targetId; });
            if (member == null) return;

            member.fingerprint_template = e.TemplateBase64;
            member.updated_at = DateTime.UtcNow.ToString("o");
            cache.SaveMembers(members);
            fingerprint.SetMembersPool(members);
            PopulateMembersGrid();

            string effectiveGym = string.IsNullOrWhiteSpace(member.gym_id) ? config.gymId : member.gym_id;
            SupabaseResult<bool> cloudRes = await supabase.SaveMemberFingerprintAsync(member.id, effectiveGym, e.TemplateBase64);
            if (!cloudRes.Ok)
            {
                Dictionary<string, string> q = new Dictionary<string, string>();
                q["memberId"] = member.id;
                q["gymId"] = effectiveGym;
                q["template"] = e.TemplateBase64;
                cache.Enqueue("fingerprint", json.Serialize(q));
            }

            MessageBox.Show(
                cloudRes.Ok
                    ? "Huella guardada para " + member.name + " y sincronizada con Supabase ✓"
                    : "Huella guardada en caché local para " + member.name + " (se subirá al volver internet).",
                "Enrolamiento Biométrico Completo",
                MessageBoxButtons.OK,
                MessageBoxIcon.Information
            );
        }

        private void PromptLinkUnknownFingerprint()
        {
            if (members.Count == 0)
            {
                MessageBox.Show("No hay socios cargados todavía.", "Vincular Huella", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            using (Form dlg = new Form())
            {
                dlg.Text = "Vincular Huella Nueva a Socio";
                dlg.Size = new Size(440, 380);
                dlg.StartPosition = FormStartPosition.CenterParent;
                dlg.BackColor = BgDark;
                dlg.ForeColor = TextPrimary;

                TextBox filter = CreateDarkTextBox("", new Point(16, 14), 392);
                ListBox list = new ListBox();
                list.Location = new Point(16, 52);
                list.Size = new Size(392, 230);
                list.BackColor = InputDark;
                list.ForeColor = TextPrimary;

                Action reload = delegate
                {
                    string q = (filter.Text ?? "").Trim().ToLowerInvariant();
                    list.Items.Clear();
                    for (int i = 0; i < members.Count; i++)
                    {
                        MemberRecord m = members[i];
                        if (string.IsNullOrEmpty(q) || (m.name ?? "").ToLowerInvariant().Contains(q) || (m.phone ?? "").Contains(q))
                        {
                            list.Items.Add(new MemberListItem(m));
                        }
                    }
                };
                filter.TextChanged += delegate { reload(); };
                reload();

                Button okBtn = CreateButton("Iniciar Enrolamiento (4 toques)", AccentGreen, Color.Black);
                okBtn.Location = new Point(16, 294);
                okBtn.Size = new Size(392, 36);
                okBtn.Click += delegate
                {
                    MemberListItem sel = list.SelectedItem as MemberListItem;
                    if (sel != null)
                    {
                        dlg.DialogResult = DialogResult.OK;
                        BeginEnrollmentForMember(sel.Member);
                        dlg.Close();
                    }
                };

                dlg.Controls.Add(filter);
                dlg.Controls.Add(list);
                dlg.Controls.Add(okBtn);
                dlg.ShowDialog(this);
            }
        }

        private void ShowCreateMemberDialog()
        {
            using (Form dlg = new Form())
            {
                dlg.Text = "Nuevo Socio";
                dlg.Size = new Size(400, 320);
                dlg.StartPosition = FormStartPosition.CenterParent;
                dlg.BackColor = BgDark;
                dlg.ForeColor = TextPrimary;

                dlg.Controls.Add(MakeFieldLabel("Nombre completo:", 16, 20));
                TextBox txtName = CreateDarkTextBox("", new Point(140, 17), 220);
                dlg.Controls.Add(txtName);

                dlg.Controls.Add(MakeFieldLabel("Teléfono (10 dígitos):", 16, 60));
                TextBox txtPhone = CreateDarkTextBox("", new Point(140, 57), 220);
                dlg.Controls.Add(txtPhone);

                dlg.Controls.Add(MakeFieldLabel("Plan:", 16, 100));
                TextBox txtPlan = CreateDarkTextBox("Mensualidad", new Point(140, 97), 220);
                dlg.Controls.Add(txtPlan);

                dlg.Controls.Add(MakeFieldLabel("Vencimiento:", 16, 140));
                TextBox txtExp = CreateDarkTextBox(DateTime.Today.AddMonths(1).ToString("yyyy-MM-dd"), new Point(140, 137), 220);
                dlg.Controls.Add(txtExp);

                Button btnSave = CreateButton("Guardar Socio", AccentGreen, Color.Black);
                btnSave.Location = new Point(16, 200);
                btnSave.Size = new Size(344, 38);
                btnSave.Click += async delegate
                {
                    if (string.IsNullOrWhiteSpace(txtName.Text)) return;
                    MemberRecord m = new MemberRecord();
                    m.id = "SOC-" + DateTime.UtcNow.Ticks.ToString().Substring(10);
                    m.gym_id = config.gymId;
                    m.name = txtName.Text.Trim();
                    m.phone = txtPhone.Text.Trim();
                    m.plan = string.IsNullOrWhiteSpace(txtPlan.Text) ? "Mensualidad" : txtPlan.Text.Trim();
                    m.expiry_date = txtExp.Text.Trim();
                    m.status = "active";

                    members.Insert(0, m);
                    cache.SaveMembers(members);
                    fingerprint.SetMembersPool(members);
                    PopulateMembersGrid();
                    RefreshQuickSearch();

                    SupabaseResult<bool> res = await supabase.UpsertMemberAsync(m);
                    if (!res.Ok) cache.Enqueue("member", json.Serialize(m));
                    dlg.Close();
                };

                dlg.Controls.Add(btnSave);
                dlg.ShowDialog(this);
            }
        }

        private async void HandleAddMovement()
        {
            decimal amount;
            if (!decimal.TryParse(txtMvAmount.Text, NumberStyles.Any, CultureInfo.InvariantCulture, out amount) || amount <= 0m)
            {
                MessageBox.Show("Ingresa un monto válido.", "Caja", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            CashMovement mv = new CashMovement();
            mv.gym_id = config.gymId;
            mv.tipo = Convert.ToString(cmbMvType.SelectedItem ?? "ingreso");
            mv.concepto = string.IsNullOrWhiteSpace(txtMvConcept.Text) ? "Movimiento recepción" : txtMvConcept.Text.Trim();
            mv.metodo = Convert.ToString(cmbMvMethod.SelectedItem ?? "Efectivo");
            mv.monto_mxn = amount;
            mv.operador = string.IsNullOrWhiteSpace(txtMvOperator.Text) ? "Recepción" : txtMvOperator.Text.Trim();

            movements.Insert(0, mv);
            cache.SaveMovements(movements);
            PopulateMovementsGrid();

            if (chkPrintTicket.Checked)
            {
                TicketPrinterService.PrintMovementTicket(config, mv);
            }

            SupabaseResult<bool> res = await supabase.UpsertMovementAsync(mv);
            if (!res.Ok) cache.Enqueue("movement", json.Serialize(mv));
        }

        private async void HandleCloseShiftCut()
        {
            decimal fondo = 0m;
            decimal counted = 0m;
            decimal.TryParse(txtShiftFondo.Text, NumberStyles.Any, CultureInfo.InvariantCulture, out fondo);
            decimal.TryParse(txtShiftCounted.Text, NumberStyles.Any, CultureInfo.InvariantCulture, out counted);

            string today = DateTime.Today.ToString("yyyy-MM-dd");
            decimal cashIn = 0m;
            decimal cashOut = 0m;
            decimal totalIn = 0m;
            decimal totalOut = 0m;

            for (int i = 0; i < movements.Count; i++)
            {
                CashMovement mv = movements[i];
                if (mv.fecha != today) continue;
                if (mv.tipo == "gasto")
                {
                    totalOut += mv.monto_mxn;
                    if (mv.metodo == "Efectivo") cashOut += mv.monto_mxn;
                }
                else
                {
                    totalIn += mv.monto_mxn;
                    if (mv.metodo == "Efectivo") cashIn += mv.monto_mxn;
                }
            }

            CashShiftCut cut = new CashShiftCut();
            cut.id = "CUT-" + DateTime.Now.ToString("yyyyMMdd-HHmmss");
            cut.gym_id = config.gymId;
            cut.turno = DateTime.Now.Hour < 14 ? "Matutino" : "Vespertino";
            cut.fecha_iso = today;
            cut.hora_cierre = DateTime.Now.ToString("HH:mm");
            cut.trabajador_nombre = string.IsNullOrWhiteSpace(txtMvOperator.Text) ? "Recepción" : txtMvOperator.Text.Trim();
            cut.fondo_inicial_mxn = fondo;
            cut.efectivo_ingresos_mxn = cashIn;
            cut.efectivo_egresos_mxn = cashOut;
            cut.efectivo_esperado_mxn = fondo + cashIn - cashOut;
            cut.efectivo_contado_mxn = counted;
            cut.diferencia_efectivo_mxn = counted - cut.efectivo_esperado_mxn;
            cut.neto_mxn = totalIn - totalOut;
            cut.created_at = DateTime.UtcNow.ToString("o");

            shifts.Insert(0, cut);
            cache.SaveShifts(shifts);
            string printStatus = TicketPrinterService.PrintShiftCutTicket(config, cut);

            SupabaseResult<bool> res = await supabase.UpsertShiftCutAsync(cut);
            if (!res.Ok) cache.Enqueue("shift", json.Serialize(cut));

            MessageBox.Show(
                "Corte cerrado (" + cut.turno + ")\nEsperado: $" + cut.efectivo_esperado_mxn.ToString("N2") +
                "\nContado: $" + cut.efectivo_contado_mxn.ToString("N2") +
                "\nDiferencia: $" + cut.diferencia_efectivo_mxn.ToString("N2") + "\n" + printStatus,
                "Corte de Turno",
                MessageBoxButtons.OK,
                MessageBoxIcon.Information
            );
        }

        private async void ConnectGymBySlugAsync()
        {
            AppConfig nextCfg = BuildConfigFromInputs();
            supabase.UpdateConfig(nextCfg);
            string slug = (txtGymSlug.Text ?? "").Trim();
            if (slug == "default")
            {
                nextCfg.gymId = "default";
                nextCfg.gymSlug = "";
                config = nextCfg;
                cache.SaveConfig(config);
                SyncNowAsync();
                return;
            }
            SupabaseResult<GymInfo> res = await supabase.ResolveGymBySlugOrIdAsync(slug);
            if (res.Ok && res.Data != null)
            {
                nextCfg.gymId = res.Data.gym_id;
                nextCfg.gymSlug = res.Data.slug ?? slug;
                nextCfg.gymName = string.IsNullOrWhiteSpace(res.Data.nombre_gym) ? nextCfg.gymName : res.Data.nombre_gym;
                config = nextCfg;
                cache.SaveConfig(config);
                lblGymTitle.Text = config.gymName + "  ·  Recepción Biométrica";
                SyncNowAsync();
                MessageBox.Show("Conectado a " + config.gymName + " (gym_id: " + config.gymId + ")", "Gimnasio Conectado", MessageBoxButtons.OK, MessageBoxIcon.Information);
            }
            else
            {
                MessageBox.Show(res.Error ?? "No se pudo conectar al gimnasio.", "Supabase", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }

        private void SaveSettingsFromUi()
        {
            config = BuildConfigFromInputs();
            cache.SaveConfig(config);
            supabase.UpdateConfig(config);
            syncTimer.Interval = Math.Max(5000, config.syncIntervalSeconds * 1000);
            btnOpenTurnstileHero.Text = "Abrir Torniquete (" + config.comPort + ")";
            lblComPill.Text = "Torniquete: " + config.comPort;
            MessageBox.Show("Configuración guardada en appsettings.json ✓", "Configuración", MessageBoxButtons.OK, MessageBoxIcon.Information);
        }

        private AppConfig BuildConfigFromInputs()
        {
            AppConfig c = new AppConfig();
            c.supabaseUrl = (txtSupaUrl.Text ?? "").Trim();
            c.supabaseAnonKey = (txtSupaKey.Text ?? "").Trim();
            c.gymId = string.IsNullOrWhiteSpace(config.gymId) ? "default" : config.gymId;
            c.gymSlug = (txtGymSlug.Text ?? "").Trim();
            c.gymName = config.gymName;
            c.comPort = string.IsNullOrWhiteSpace(cmbComPorts.Text) ? "COM5" : cmbComPorts.Text.Trim().ToUpperInvariant();
            int baud;
            c.baudRate = int.TryParse(txtBaudRate.Text, out baud) && baud > 0 ? baud : 9600;
            int pulse;
            c.pulseMs = int.TryParse(txtPulseMs.Text, out pulse) && pulse > 0 ? pulse : 350;
            c.serialCommand = Convert.ToString(cmbSerialCmd.SelectedItem ?? "OPEN");
            c.defaultPrinter = cmbPrinters.Text ?? "";
            c.paperWidth = Convert.ToString(cmbPaperWidth.SelectedItem ?? "58mm");
            int sec;
            c.syncIntervalSeconds = int.TryParse(txtSyncSec.Text, out sec) && sec >= 5 ? sec : 10;
            return c;
        }

        private void HandleManualSelectedCheckin()
        {
            MemberListItem item = lstQuickMatches.SelectedItem as MemberListItem;
            if (item == null) return;
            HandleMemberCheckin(item.Member, "manual", false);
        }

        private void RefreshQuickSearch()
        {
            string q = (txtQuickSearch != null ? txtQuickSearch.Text : "") ?? "";
            q = q.Trim().ToLowerInvariant();
            lstQuickMatches.Items.Clear();
            int added = 0;
            for (int i = 0; i < members.Count; i++)
            {
                MemberRecord m = members[i];
                if (string.IsNullOrEmpty(q)
                    || (m.name ?? "").ToLowerInvariant().Contains(q)
                    || (m.phone ?? "").Contains(q)
                    || (m.id ?? "").ToLowerInvariant().Contains(q))
                {
                    lstQuickMatches.Items.Add(new MemberListItem(m));
                    added++;
                    if (added >= 40) break;
                }
            }
        }

        private void PopulateMembersGrid()
        {
            if (gridMembers == null) return;
            string q = (txtMembersSearch != null ? txtMembersSearch.Text : "") ?? "";
            q = q.Trim().ToLowerInvariant();
            gridMembers.Rows.Clear();

            for (int i = 0; i < members.Count; i++)
            {
                MemberRecord m = members[i];
                if (!string.IsNullOrEmpty(q)
                    && !(m.name ?? "").ToLowerInvariant().Contains(q)
                    && !(m.phone ?? "").Contains(q)
                    && !(m.id ?? "").ToLowerInvariant().Contains(q))
                {
                    continue;
                }
                gridMembers.Rows.Add(
                    m.id,
                    m.name,
                    m.phone,
                    m.plan,
                    m.IsAccessAllowed() ? "Activa" : "Vencida",
                    m.GetExpiryLabel(),
                    m.HasFingerprint() ? "✓ Enrolada" : "Pendiente"
                );
            }
        }

        private void PopulateCheckinsGrid()
        {
            if (gridCheckins == null) return;
            gridCheckins.Rows.Clear();
            int count = Math.Min(80, checkins.Count);
            for (int i = 0; i < count; i++)
            {
                CheckinRecord c = checkins[i];
                DateTime dt;
                string timeText = DateTime.TryParse(c.created_at, out dt) ? dt.ToLocalTime().ToString("HH:mm:ss") : "";
                gridCheckins.Rows.Add(timeText, c.member_name, c.method, c.allowed ? "Permitido ✓" : "Vencido ✕");
            }
        }

        private void PopulateMovementsGrid()
        {
            if (gridMovements == null) return;
            gridMovements.Rows.Clear();
            string today = DateTime.Today.ToString("yyyy-MM-dd");
            decimal totalIn = 0m;
            decimal totalOut = 0m;

            for (int i = 0; i < movements.Count; i++)
            {
                CashMovement mv = movements[i];
                if (mv.fecha == today)
                {
                    if (mv.tipo == "gasto") totalOut += mv.monto_mxn;
                    else totalIn += mv.monto_mxn;
                }
                gridMovements.Rows.Add(mv.fecha, mv.hora, mv.tipo, mv.concepto, mv.metodo, "$" + mv.monto_mxn.ToString("N2"), mv.operador);
            }

            if (lblShiftSummary != null)
            {
                lblShiftSummary.Text = "Ingresos hoy: $" + totalIn.ToString("N2") + " | Egresos: $" + totalOut.ToString("N2") + " | Neto: $" + (totalIn - totalOut).ToString("N2");
            }
        }

        private void RefreshComPortsCombo()
        {
            cmbComPorts.Items.Clear();
            string[] ports = TurnstileSerialService.GetAvailablePorts();
            for (int i = 0; i < ports.Length; i++) cmbComPorts.Items.Add(ports[i]);
            if (!cmbComPorts.Items.Contains(config.comPort)) cmbComPorts.Items.Add(config.comPort);
            cmbComPorts.Text = config.comPort;
        }

        private void RefreshPrintersCombo()
        {
            cmbPrinters.Items.Clear();
            List<string> list = TicketPrinterService.GetInstalledPrinters();
            for (int i = 0; i < list.Count; i++) cmbPrinters.Items.Add(list[i]);
            cmbPrinters.Text = config.defaultPrinter ?? "";
        }

        private void ToggleSecondMonitor()
        {
            if (secondMonitor == null || secondMonitor.IsDisposed)
            {
                secondMonitor = new SecondMonitorForm(config.gymName);
                secondMonitor.Show();
            }
            else
            {
                secondMonitor.Focus();
            }
        }

        private void UpdateReaderPill(string message, bool ok)
        {
            lblReaderPill.Text = ok ? "U.are.U 4500 Activo ✓" : (message ?? "Sensor desconectado");
            lblReaderPill.ForeColor = ok ? AccentGreen : AccentAmber;
        }

        private void LoadHeroPhotoAsync(string url)
        {
            picMemberPhoto.Image = null;
            if (string.IsNullOrWhiteSpace(url)) return;
            System.Threading.ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    using (WebClient wc = new WebClient())
                    using (MemoryStream ms = new MemoryStream(wc.DownloadData(url)))
                    {
                        Image img = Image.FromStream(ms);
                        if (!IsDisposed)
                        {
                            BeginInvoke(new Action(delegate { picMemberPhoto.Image = img; }));
                        }
                    }
                }
                catch { }
            });
        }

        private Label CreatePill(string text, Color bg, Color fg)
        {
            Label lbl = new Label();
            lbl.Text = text;
            lbl.BackColor = bg;
            lbl.ForeColor = fg;
            lbl.Font = new Font("Segoe UI", 8.5f, FontStyle.Bold);
            lbl.TextAlign = ContentAlignment.MiddleCenter;
            lbl.BorderStyle = BorderStyle.FixedSingle;
            return lbl;
        }

        private Button CreateButton(string text, Color bg, Color fg)
        {
            Button btn = new Button();
            btn.Text = text;
            btn.BackColor = bg;
            btn.ForeColor = fg;
            btn.FlatStyle = FlatStyle.Flat;
            btn.FlatAppearance.BorderColor = BorderDark;
            btn.Font = new Font("Segoe UI", 9f, FontStyle.Bold);
            btn.Cursor = Cursors.Hand;
            return btn;
        }

        private TextBox CreateDarkTextBox(string initial, Point loc, int width)
        {
            TextBox tb = new TextBox();
            tb.Text = initial ?? "";
            tb.Location = loc;
            tb.Size = new Size(width, 28);
            tb.BackColor = InputDark;
            tb.ForeColor = TextPrimary;
            tb.BorderStyle = BorderStyle.FixedSingle;
            return tb;
        }

        private Label MakeFieldLabel(string text, int x, int y)
        {
            Label lbl = new Label();
            lbl.Text = text;
            lbl.ForeColor = TextMuted;
            lbl.Location = new Point(x, y);
            lbl.Size = new Size(185, 22);
            return lbl;
        }

        private DataGridView CreateDarkGrid()
        {
            DataGridView g = new DataGridView();
            g.BackgroundColor = InputDark;
            g.BorderStyle = BorderStyle.None;
            g.GridColor = BorderDark;
            g.EnableHeadersVisualStyles = false;
            g.ColumnHeadersDefaultCellStyle.BackColor = Color.FromArgb(15, 23, 42);
            g.ColumnHeadersDefaultCellStyle.ForeColor = TextPrimary;
            g.ColumnHeadersDefaultCellStyle.Font = new Font("Segoe UI", 9f, FontStyle.Bold);
            g.DefaultCellStyle.BackColor = InputDark;
            g.DefaultCellStyle.ForeColor = TextPrimary;
            g.DefaultCellStyle.SelectionBackColor = Color.FromArgb(16, 185, 129);
            g.DefaultCellStyle.SelectionForeColor = Color.Black;
            g.RowHeadersVisible = false;
            g.AllowUserToAddRows = false;
            g.AllowUserToDeleteRows = false;
            g.ReadOnly = true;
            g.SelectionMode = DataGridViewSelectionMode.FullRowSelect;
            g.AutoSizeColumnsMode = DataGridViewAutoSizeColumnsMode.Fill;
            return g;
        }

        private class MemberListItem
        {
            public MemberRecord Member { get; private set; }
            public MemberListItem(MemberRecord m) { Member = m; }
            public override string ToString()
            {
                string st = Member.IsAccessAllowed() ? "ACTIVO" : "VENCIDO";
                string fp = Member.HasFingerprint() ? "Huella ✓" : "Sin huella";
                return Member.name + "  (" + (Member.plan ?? "Plan") + " · " + st + " · " + fp + ")";
            }
        }
    }
}
