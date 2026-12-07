using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Printing;
using System.Globalization;

namespace JsoRecepcion
{
    public static class TicketPrinterService
    {
        public static List<string> GetInstalledPrinters()
        {
            List<string> list = new List<string>();
            try
            {
                foreach (string p in PrinterSettings.InstalledPrinters)
                {
                    list.Add(p);
                }
            }
            catch { }
            return list;
        }

        public static string PrintLines(string printerName, string paperWidth, string title, List<string> lines)
        {
            try
            {
                PrintDocument doc = new PrintDocument();
                if (!string.IsNullOrWhiteSpace(printerName))
                {
                    doc.PrinterSettings.PrinterName = printerName;
                }
                if (!doc.PrinterSettings.IsValid)
                {
                    doc.PrinterSettings = new PrinterSettings();
                }

                bool is80 = string.Equals(paperWidth, "80mm", StringComparison.OrdinalIgnoreCase);
                int widthHundredthsInch = is80 ? 315 : 228; // ~80mm or ~58mm
                doc.DefaultPageSettings.PaperSize = new PaperSize("ThermalReceipt", widthHundredthsInch, 1200);
                doc.DefaultPageSettings.Margins = new Margins(8, 8, 10, 10);

                doc.PrintPage += delegate(object sender, PrintPageEventArgs e)
                {
                    Font headerFont = new Font("Consolas", is80 ? 10.5f : 9.0f, FontStyle.Bold);
                    Font bodyFont = new Font("Consolas", is80 ? 8.5f : 7.5f, FontStyle.Regular);
                    Brush brush = Brushes.Black;
                    float y = 8f;
                    float lineHeight = bodyFont.GetHeight(e.Graphics) + 3f;

                    e.Graphics.DrawString(title, headerFont, brush, 6f, y);
                    y += headerFont.GetHeight(e.Graphics) + 6f;

                    if (lines != null)
                    {
                        for (int i = 0; i < lines.Count; i++)
                        {
                            e.Graphics.DrawString(lines[i] ?? "", bodyFont, brush, 6f, y);
                            y += lineHeight;
                        }
                    }

                    e.HasMorePages = false;
                };

                doc.Print();
                return "Ticket impreso en " + doc.PrinterSettings.PrinterName + " ✓";
            }
            catch (Exception ex)
            {
                return "Error al imprimir ticket: " + ex.Message;
            }
        }

        public static string PrintMovementTicket(AppConfig cfg, CashMovement mv)
        {
            string gymName = cfg != null && !string.IsNullOrWhiteSpace(cfg.gymName) ? cfg.gymName : "J$O GYM";
            List<string> lines = new List<string>();
            lines.Add("--------------------------------");
            lines.Add("Fecha: " + mv.fecha + " " + mv.hora);
            lines.Add("Turno: " + mv.turno);
            lines.Add("Tipo : " + (mv.tipo == "gasto" ? "EGRESO / GASTO" : "INGRESO"));
            lines.Add("Conc.: " + mv.concepto);
            lines.Add("Pago : " + mv.metodo);
            lines.Add("Total: $" + mv.monto_mxn.ToString("N2", CultureInfo.InvariantCulture) + " MXN");
            lines.Add("--------------------------------");
            lines.Add("Gracias por entrenar en " + gymName);
            lines.Add(" ");
            return PrintLines(cfg != null ? cfg.defaultPrinter : "", cfg != null ? cfg.paperWidth : "58mm", gymName, lines);
        }

        public static string PrintShiftCutTicket(AppConfig cfg, CashShiftCut cut)
        {
            string gymName = cfg != null && !string.IsNullOrWhiteSpace(cfg.gymName) ? cfg.gymName : "J$O GYM";
            List<string> lines = new List<string>();
            lines.Add("CORTE DE TURNO - " + cut.turno);
            lines.Add("--------------------------------");
            lines.Add("Fecha   : " + cut.fecha_iso + " " + cut.hora_cierre);
            lines.Add("Operador: " + cut.trabajador_nombre);
            lines.Add("Fondo   : $" + cut.fondo_inicial_mxn.ToString("N2", CultureInfo.InvariantCulture));
            lines.Add("Ingresos: $" + cut.efectivo_ingresos_mxn.ToString("N2", CultureInfo.InvariantCulture));
            lines.Add("Egresos : $" + cut.efectivo_egresos_mxn.ToString("N2", CultureInfo.InvariantCulture));
            lines.Add("Esperado: $" + cut.efectivo_esperado_mxn.ToString("N2", CultureInfo.InvariantCulture));
            lines.Add("Contado : $" + cut.efectivo_contado_mxn.ToString("N2", CultureInfo.InvariantCulture));
            lines.Add("Dif.    : $" + cut.diferencia_efectivo_mxn.ToString("N2", CultureInfo.InvariantCulture));
            lines.Add("Neto    : $" + cut.neto_mxn.ToString("N2", CultureInfo.InvariantCulture));
            lines.Add("--------------------------------");
            lines.Add(" ");
            return PrintLines(cfg != null ? cfg.defaultPrinter : "", cfg != null ? cfg.paperWidth : "58mm", gymName, lines);
        }
    }
}
