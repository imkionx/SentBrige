using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;

namespace SentBrige {
    internal static class Design {
        internal static readonly Color Ink = Color.FromArgb(33, 33, 59);
        internal static readonly Color Muted = Color.FromArgb(95, 98, 123);
        internal static readonly Color Accent = Color.FromArgb(85, 71, 199);
        internal static readonly Color Tint = Color.FromArgb(241, 240, 255);
        internal static readonly Color Green = Color.FromArgb(7, 125, 106);
        internal static readonly Color Line = Color.FromArgb(232, 231, 243);

        internal static Font Type(float size, bool strong) {
            return new Font("Microsoft YaHei UI", size, strong ? FontStyle.Bold : FontStyle.Regular, GraphicsUnit.Pixel);
        }

        internal static void Box(Graphics g, Brush brush, float x, float y, float w, float h, float r) {
            using (var path = new GraphicsPath()) {
                path.AddArc(x, y, r*2, r*2, 180, 90);
                path.AddArc(x+w-r*2, y, r*2, r*2, 270, 90);
                path.AddArc(x+w-r*2, y+h-r*2, r*2, r*2, 0, 90);
                path.AddArc(x, y+h-r*2, r*2, r*2, 90, 90);
                path.CloseFigure();
                g.FillPath(brush, path);
            }
        }

        internal static void Logo(Graphics g, float x, float y, float side) {
            var saved = g.Save();
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TranslateTransform(x,y);
            g.ScaleTransform(side / 32, side / 32);
            using (var violet = new LinearGradientBrush(new Point(0,0), new Point(30,32),
                       Color.FromArgb(115, 100, 226), Color.FromArgb(74,57,189)))
            using (var pen = new Pen(Color.White, 2.25f)) {
                Box(g, violet, 0, 0, 32, 32, 9);
                pen.StartCap = pen.EndCap = LineCap.Round;
                for (int i = 0; i < 2; ++i) {
                    g.DrawLine(pen, 7, 10, 18, 10);
                    g.DrawArc(pen, 14, 10, 8, 8, -90, 180);
                    g.DrawLine(pen, 18, 18, 15, 18);
                    g.TranslateTransform(32, 32);
                    g.RotateTransform(180);
                    pen.Color = Color.FromArgb(132,241,212);
                }
            }
            g.Restore(saved);
        }
    }

    internal sealed class ActionButton : Button {
        readonly bool primary, link;
        bool hover;
        internal ActionButton(string text, bool primary, bool link) {
            this.primary = primary;
            this.link = link;
            Text = text;
            Cursor = Cursors.Hand;
            FlatStyle = FlatStyle.Flat;
            FlatAppearance.BorderSize = 0;
            SetStyle(ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer, true);
        }

        protected override void OnMouseEnter(EventArgs e) { hover = true; Invalidate(); base.OnMouseEnter(e); }
        protected override void OnMouseLeave(EventArgs e) { hover = false; Invalidate(); base.OnMouseLeave(e); }
        protected override void OnPaint(PaintEventArgs e) {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.Clear(Parent.BackColor);
            Color background = primary ? (hover ? Color.FromArgb(64,50,173) : Design.Accent) :
                               hover ? Color.FromArgb(229,226,255) : Design.Tint;
            if (!link || hover) {
                using (var brush = new SolidBrush(background))
                    Design.Box(g, brush, 0, 0, Width-1, Height-1, Height/4);
            }
            TextRenderer.DrawText(g, Text, Font, ClientRectangle, primary ? Color.White : Design.Accent,
                TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding);
            if (Focused && ShowFocusCues) ControlPaint.DrawFocusRectangle(g, Rectangle.Inflate(ClientRectangle,-4,-4));
        }
    }
}
