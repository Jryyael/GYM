using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Printing;

namespace JsoRecepcion
{
    public static class TicketPrinterService
    {
        private static readonly string[] VirtualPrinterKeywords = new[]
        {
            "microsoft print to pdf",
            "microsoft xps document writer",
            "onenote",
            "send to onenote",
            "fax",
            "adobe pdf",
            "cutepdf",
            "foxit"
        };

        public static List<string> GetPhysicalTicketPrinters()
        {
            List<string> physical = new List<string>();
            foreach (string name in GetInstalledPrinters())
            {
                string lower = (name ?? "").Trim().ToLowerInvariant();
                if (string.IsNullOrEmpty(lower)) continue;
                bool isVirtual = false;
                foreach (string kw in VirtualPrinterKeywords)
                {
                    if (lower.Contains(kw))
                    {
                        isVirtual = true;
                        break;
                    }
                }
                if (!isVirtual)
                {
                    physical.Add(name);
                }
            }
            return physical;
        }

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

        public static (bool ok, string message) PrintLines(string printerName, string paperWidth, string title, List<string> lines)
        {
            try
            {
                using PrintDocument doc = new PrintDocument();
                if (!string.IsNullOrWhiteSpace(printerName))
                {
                    doc.PrinterSettings.PrinterName = printerName;
                }
                if (!doc.PrinterSettings.IsValid)
                {
                    doc.PrinterSettings = new PrinterSettings();
                }

                bool is80 = string.Equals(paperWidth, "80mm", StringComparison.OrdinalIgnoreCase);
                int widthHundredthsInch = is80 ? 315 : 228;
                doc.DefaultPageSettings.PaperSize = new PaperSize("ThermalReceipt", widthHundredthsInch, 1200);
                doc.DefaultPageSettings.Margins = new Margins(8, 8, 10, 10);

                doc.PrintPage += (_, e) =>
                {
                    using Font headerFont = new Font("Consolas", is80 ? 10.5f : 9.0f, FontStyle.Bold);
                    using Font bodyFont = new Font("Consolas", is80 ? 8.5f : 7.5f, FontStyle.Regular);
                    Brush brush = Brushes.Black;
                    float y = 8f;
                    float lineHeight = bodyFont.GetHeight(e.Graphics) + 3f;

                    e.Graphics.DrawString(string.IsNullOrWhiteSpace(title) ? "J$O GYM" : title, headerFont, brush, 6f, y);
                    y += headerFont.GetHeight(e.Graphics) + 6f;

                    if (lines != null)
                    {
                        foreach (string line in lines)
                        {
                            e.Graphics.DrawString(line ?? "", bodyFont, brush, 6f, y);
                            y += lineHeight;
                        }
                    }

                    e.HasMorePages = false;
                };

                doc.Print();
                return (true, "Ticket impreso en " + doc.PrinterSettings.PrinterName + " ✓");
            }
            catch (Exception ex)
            {
                return (false, "Error al imprimir ticket: " + ex.Message);
            }
        }
    }
}
