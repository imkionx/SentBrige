using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;

namespace SentBrige {
    static class IconMaker {
        static void Main(string[] args) {
            int[] sizes = { 16, 24, 32, 48, 64, 128, 256 };
            using (var file = new BinaryWriter(File.Create(args[0]))) {
                file.Write((ushort)0);
                file.Write((ushort)1);
                file.Write((ushort)sizes.Length);
                int offset = 6 + sizes.Length * 16;
                foreach (int size in sizes) {
                    using (var bmp = new Bitmap(size, size))
                    using (var stream = new MemoryStream()) {
                        using (var g = Graphics.FromImage(bmp)) Design.Logo(g, 0, 0, size);
                        bmp.Save(stream,ImageFormat.Png);
                        byte[] bytes = stream.ToArray();
                        file.Write((byte)size);
                        file.Write((byte)size);
                        file.Write((ushort)0);
                        file.Write((ushort)1);
                        file.Write((ushort)32);
                        file.Write(bytes.Length);
                        file.Write(offset);
                        long here = file.BaseStream.Position;
                        file.BaseStream.Position = offset;
                        file.Write(bytes);
                        offset += bytes.Length;
                        file.BaseStream.Position = here;
                    }
                }
            }
        }
    }
}
