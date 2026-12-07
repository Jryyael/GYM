using System;
using System.Drawing;
using System.Net;
using System.Windows.Forms;

namespace JsoRecepcion
{
    public class SecondMonitorForm : Form
    {
        private readonly Label lblGym;
        private readonly Label lblClock;
        private readonly Label lblMemberName;
        private readonly Label lblStatusBanner;
        private readonly Label lblDetails;
        private readonly PictureBox picPhoto;
        private readonly Timer clockTimer;

        public SecondMonitorForm(string gymName)
        {
            Text = "J$O Recepción — Pantalla Socio";
            BackColor = Color.FromArgb(10, 15, 28);
            ForeColor = Color.White;
            FormBorderStyle = FormBorderStyle.Sizable;
            MinimumSize = new Size(720, 480);

            Screen[] screens = Screen.AllScreens;
            if (screens.Length > 1)
            {
                Screen secondary = screens[0].Primary ? screens[1] : screens[0];
                StartPosition = FormStartPosition.Manual;
                Bounds = secondary.Bounds;
                WindowState = FormWindowState.Maximized;
            }
            else
            {
                StartPosition = FormStartPosition.CenterScreen;
                Size = new Size(920, 620);
            }

            lblGym = new Label();
            lblGym.Text = string.IsNullOrWhiteSpace(gymName) ? "J$O GYM" : gymName;
            lblGym.Font = new Font("Segoe UI", 24f, FontStyle.Bold);
            lblGym.ForeColor = Color.FromArgb(52, 211, 153);
            lblGym.Location = new Point(40, 28);
            lblGym.Size = new Size(650, 48);

            lblClock = new Label();
            lblClock.Text = DateTime.Now.ToString("HH:mm:ss");
            lblClock.Font = new Font("Consolas", 22f, FontStyle.Bold);
            lblClock.ForeColor = Color.FromArgb(148, 163, 184);
            lblClock.Anchor = AnchorStyles.Top | AnchorStyles.Right;
            lblClock.TextAlign = ContentAlignment.MiddleRight;
            lblClock.Location = new Point(Width - 260, 28);
            lblClock.Size = new Size(210, 48);

            picPhoto = new PictureBox();
            picPhoto.Size = new Size(210, 210);
            picPhoto.Location = new Point(40, 110);
            picPhoto.BackColor = Color.FromArgb(30, 41, 59);
            picPhoto.SizeMode = PictureBoxSizeMode.Zoom;
            picPhoto.BorderStyle = BorderStyle.FixedSingle;

            lblStatusBanner = new Label();
            lblStatusBanner.Text = "COLOCA TU HUELLA EN EL SENSOR";
            lblStatusBanner.Font = new Font("Segoe UI", 22f, FontStyle.Bold);
            lblStatusBanner.BackColor = Color.FromArgb(30, 41, 59);
            lblStatusBanner.ForeColor = Color.White;
            lblStatusBanner.TextAlign = ContentAlignment.MiddleLeft;
            lblStatusBanner.Padding = new Padding(16, 0, 16, 0);
            lblStatusBanner.Location = new Point(280, 110);
            lblStatusBanner.Size = new Size(580, 64);
            lblStatusBanner.Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right;

            lblMemberName = new Label();
            lblMemberName.Text = "Bienvenido";
            lblMemberName.Font = new Font("Segoe UI", 30f, FontStyle.Bold);
            lblMemberName.ForeColor = Color.White;
            lblMemberName.Location = new Point(280, 190);
            lblMemberName.Size = new Size(580, 60);
            lblMemberName.Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right;

            lblDetails = new Label();
            lblDetails.Text = "Sistema biométrico DigitalPersona U.are.U 4500 activo";
            lblDetails.Font = new Font("Segoe UI", 16f, FontStyle.Regular);
            lblDetails.ForeColor = Color.FromArgb(203, 213, 225);
            lblDetails.Location = new Point(280, 265);
            lblDetails.Size = new Size(580, 90);
            lblDetails.Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right;

            Controls.Add(lblGym);
            Controls.Add(lblClock);
            Controls.Add(picPhoto);
            Controls.Add(lblStatusBanner);
            Controls.Add(lblMemberName);
            Controls.Add(lblDetails);

            clockTimer = new Timer();
            clockTimer.Interval = 1000;
            clockTimer.Tick += delegate { lblClock.Text = DateTime.Now.ToString("HH:mm:ss"); };
            clockTimer.Start();
        }

        public void ShowCheckin(MemberRecord member, bool allowed, string message)
        {
            if (InvokeRequired)
            {
                BeginInvoke(new Action<MemberRecord, bool, string>(ShowCheckin), member, allowed, message);
                return;
            }

            if (member == null)
            {
                lblStatusBanner.BackColor = Color.FromArgb(180, 83, 9);
                lblStatusBanner.Text = "HUELLA NO REGISTRADA";
                lblMemberName.Text = "Solicita apoyo en recepción";
                lblDetails.Text = message ?? "Acércate con el encargado para vincular tu huella.";
                picPhoto.Image = null;
                return;
            }

            int days = member.GetDaysRemaining();
            lblStatusBanner.BackColor = allowed ? Color.FromArgb(5, 150, 105) : Color.FromArgb(220, 38, 38);
            lblStatusBanner.Text = allowed ? "ACCESO PERMITIDO · ADELANTE" : "MEMBRESÍA VENCIDA · RENOVAR EN CAJA";
            lblMemberName.Text = member.name;
            lblDetails.Text = "Plan: " + (member.plan ?? "Mensualidad")
                + "\nVencimiento: " + member.GetExpiryLabel()
                + "  (" + (days >= 0 ? days + " días restantes" : Math.Abs(days) + " días vencido") + ")";

            LoadPhotoAsync(member.photo_url);
        }

        private void LoadPhotoAsync(string url)
        {
            picPhoto.Image = null;
            if (string.IsNullOrWhiteSpace(url)) return;
            System.Threading.ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    using (WebClient wc = new WebClient())
                    using (System.IO.MemoryStream ms = new System.IO.MemoryStream(wc.DownloadData(url)))
                    {
                        Image img = Image.FromStream(ms);
                        if (!IsDisposed)
                        {
                            BeginInvoke(new Action(delegate { picPhoto.Image = img; }));
                        }
                    }
                }
                catch { }
            });
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing && clockTimer != null) clockTimer.Dispose();
            base.Dispose(disposing);
        }
    }
}
