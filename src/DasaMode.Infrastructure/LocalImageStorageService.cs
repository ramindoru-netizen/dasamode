using System;
using System.Globalization;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using DasaMode.Application.Interfaces;
using SkiaSharp;

namespace DasaMode.Infrastructure.Services;

public sealed class LocalImageStorageService : IImageStorageService
{
    private const int MaxUploadBytes = 10 * 1024 * 1024;
    private const long MaxPixels = 24_000_000;
    private const int MaxDimension = 8192;
    private const int FullSize = 1800;
    private const int ThumbnailSize = 400;

    // Bound simultaneous image processing to limit memory and CPU usage.
    private static readonly SemaphoreSlim ProcessingGate = new(2, 2);
    private readonly string _rootPath;

    public LocalImageStorageService(string rootPath)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(rootPath);

        if (!Path.IsPathFullyQualified(rootPath))
            throw new ArgumentException(
                "The image storage root must be an absolute path.", nameof(rootPath));

        _rootPath = Path.GetFullPath(rootPath);
    }

    public async Task<StoredProductImage> SaveAsync(
        int productId,
        Stream source,
        CancellationToken cancellationToken = default)
    {
        if (productId <= 0)
            throw new ArgumentOutOfRangeException(nameof(productId));

        ArgumentNullException.ThrowIfNull(source);

        if (!source.CanRead)
            throw new InvalidDataException("The image stream cannot be read.");

        await ProcessingGate.WaitAsync(cancellationToken);

        try
        {
            byte[] input = await ReadUploadAsync(source, cancellationToken);

            // Decode file contents rather than trusting the supplied extension or MIME type.
            using var data = SKData.CreateCopy(input);
            using var codec = SKCodec.Create(data)
                ?? throw new InvalidDataException("The file is not a valid image.");

            if (codec.EncodedFormat is not (
                SKEncodedImageFormat.Jpeg or
                SKEncodedImageFormat.Png or
                SKEncodedImageFormat.Webp))
            {
                throw new InvalidDataException("Only JPG, PNG and WebP images are accepted.");
            }

            var info = codec.Info;

            if (info.Width <= 0 || info.Height <= 0 ||
                info.Width > MaxDimension || info.Height > MaxDimension ||
                (long)info.Width * info.Height > MaxPixels)
            {
                throw new InvalidDataException("The image dimensions are too large.");
            }

            if (codec.FrameCount > 1)
                throw new InvalidDataException("Animated images are not supported.");

            cancellationToken.ThrowIfCancellationRequested();

            // Decode into sRGB for consistent web display.
            using var colorSpace = SKColorSpace.CreateSrgb();
            var decodeInfo = new SKImageInfo(
                info.Width, info.Height,
                SKColorType.Rgba8888, SKAlphaType.Premul, colorSpace);

            using var bitmap = new SKBitmap(decodeInfo);

            if (bitmap.GetPixels() == IntPtr.Zero)
                throw new IOException("Unable to allocate memory for the image.");

            if (codec.GetPixels(decodeInfo, bitmap.GetPixels()) != SKCodecResult.Success)
                throw new InvalidDataException("The image could not be decoded completely.");

            var full = RenderWebp(bitmap, codec.EncodedOrigin, FullSize, 85, colorSpace);
            cancellationToken.ThrowIfCancellationRequested();

            var thumbnail = RenderWebp(bitmap, codec.EncodedOrigin, ThumbnailSize, 78, colorSpace);
            cancellationToken.ThrowIfCancellationRequested();

            // Store only the processed image and its thumbnail, not the original upload.
            string key = productId.ToString(CultureInfo.InvariantCulture)
                + "/" + Guid.NewGuid().ToString("N") + ".webp";

            string fullPath = ResolvePath(key, thumbnail: false);
            string thumbnailPath = ResolvePath(key, thumbnail: true);

            Directory.CreateDirectory(Path.GetDirectoryName(fullPath)!);

            bool fullWritten = false;
            bool thumbnailWritten = false;

            try
            {
                await WriteNewFileAsync(fullPath, full.Bytes, cancellationToken);
                fullWritten = true;

                await WriteNewFileAsync(thumbnailPath, thumbnail.Bytes, cancellationToken);
                thumbnailWritten = true;

                cancellationToken.ThrowIfCancellationRequested();

                return new StoredProductImage(
                    key,
                    full.Width,
                    full.Height,
                    full.Bytes.LongLength,
                    "image/webp");
            }
            catch
            {
                if (fullWritten) TryDelete(fullPath);
                if (thumbnailWritten) TryDelete(thumbnailPath);
                throw;
            }
        }
        finally
        {
            ProcessingGate.Release();
        }
    }

    public Task<Stream?> OpenReadAsync(
        string storageKey,
        bool thumbnail = false,
        CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        string path = ResolvePath(storageKey, thumbnail);

        try
        {
            Stream stream = new FileStream(
                path, FileMode.Open, FileAccess.Read, FileShare.Read | FileShare.Delete,
                bufferSize: 81920,
                options: FileOptions.Asynchronous | FileOptions.SequentialScan);

            // The caller must dispose the returned stream.
            return Task.FromResult<Stream?>(stream);
        }
        catch (FileNotFoundException)
        {
            return Task.FromResult<Stream?>(null);
        }
        catch (DirectoryNotFoundException)
        {
            return Task.FromResult<Stream?>(null);
        }
    }

    public Task DeleteAsync(
        string storageKey,
        CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();

        string fullPath = ResolvePath(storageKey, thumbnail: false);
        string thumbnailPath = ResolvePath(storageKey, thumbnail: true);

        DeleteIfPresent(thumbnailPath);
        DeleteIfPresent(fullPath);

        return Task.CompletedTask;
    }

    private static async Task<byte[]> ReadUploadAsync(
        Stream source, CancellationToken cancellationToken)
    {
        using var buffer = new MemoryStream();
        byte[] chunk = new byte[81920];

        while (true)
        {
            int read = await source.ReadAsync(chunk.AsMemory(), cancellationToken);

            if (read == 0)
                break;

            if (buffer.Length + read > MaxUploadBytes)
                throw new InvalidDataException("Each image must be 10 MB or smaller.");

            buffer.Write(chunk, 0, read);
        }

        if (buffer.Length == 0)
            throw new InvalidDataException("The uploaded image is empty.");

        return buffer.ToArray();
    }

    private static (byte[] Bytes, int Width, int Height) RenderWebp(
        SKBitmap bitmap, SKEncodedOrigin origin, int maxSize, int quality,
        SKColorSpace colorSpace)
    {
        int w = bitmap.Width;
        int h = bitmap.Height;

        bool swap = origin is SKEncodedOrigin.LeftTop or SKEncodedOrigin.RightTop
            or SKEncodedOrigin.RightBottom or SKEncodedOrigin.LeftBottom;

        int orientedWidth = swap ? h : w;
        int orientedHeight = swap ? w : h;
        double scale = Math.Min(1.0, (double)maxSize / Math.Max(orientedWidth, orientedHeight));
        int width = Math.Max(1, (int)Math.Round(orientedWidth * scale));
        int height = Math.Max(1, (int)Math.Round(orientedHeight * scale));

        float sx = (float)width / orientedWidth;
        float sy = (float)height / orientedHeight;

        // All eight EXIF orientations, followed by proportional scaling.
        SKMatrix matrix = origin switch
        {
            SKEncodedOrigin.TopRight =>
                new SKMatrix(-sx, 0, w * sx, 0, sy, 0, 0, 0, 1),
            SKEncodedOrigin.BottomRight =>
                new SKMatrix(-sx, 0, w * sx, 0, -sy, h * sy, 0, 0, 1),
            SKEncodedOrigin.BottomLeft =>
                new SKMatrix(sx, 0, 0, 0, -sy, h * sy, 0, 0, 1),
            SKEncodedOrigin.LeftTop =>
                new SKMatrix(0, sx, 0, sy, 0, 0, 0, 0, 1),
            SKEncodedOrigin.RightTop =>
                new SKMatrix(0, -sx, h * sx, sy, 0, 0, 0, 0, 1),
            SKEncodedOrigin.RightBottom =>
                new SKMatrix(0, -sx, h * sx, -sy, 0, w * sy, 0, 0, 1),
            SKEncodedOrigin.LeftBottom =>
                new SKMatrix(0, sx, 0, -sy, 0, w * sy, 0, 0, 1),
            _ => new SKMatrix(sx, 0, 0, 0, sy, 0, 0, 0, 1)
        };

        var outputInfo = new SKImageInfo(
            width, height, SKColorType.Rgba8888, SKAlphaType.Premul, colorSpace);

        using var surface = SKSurface.Create(outputInfo)
            ?? throw new IOException("Unable to create the resized image.");

        var canvas = surface.Canvas;
        canvas.Clear(SKColors.Transparent);
        canvas.SetMatrix(matrix);
        canvas.DrawBitmap(bitmap, new SKPoint(0, 0),
            new SKSamplingOptions(SKFilterMode.Linear));
        canvas.Flush();

        using var image = surface.Snapshot();
        using var encoded = image.Encode(SKEncodedImageFormat.Webp, quality)
            ?? throw new IOException("Unable to encode the image as WebP.");

        byte[] bytes = encoded.ToArray();

        if (bytes.Length == 0)
            throw new IOException("The encoded image is empty.");

        return (bytes, width, height);
    }

    private string ResolvePath(string storageKey, bool thumbnail)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(storageKey);

        // Accept only canonical keys generated by this service; never accept arbitrary paths.
        string[] parts = storageKey.Split('/');

        if (parts.Length != 2 ||
            !int.TryParse(parts[0], NumberStyles.None, CultureInfo.InvariantCulture, out int id) ||
            id <= 0 || parts[0] != id.ToString(CultureInfo.InvariantCulture) ||
            !parts[1].EndsWith(".webp", StringComparison.Ordinal) ||
            !Guid.TryParseExact(parts[1][..^5], "N", out Guid imageId) ||
            parts[1] != imageId.ToString("N") + ".webp")
        {
            throw new ArgumentException("Invalid image storage key.", nameof(storageKey));
        }

        string name = imageId.ToString("N") + (thumbnail ? ".thumb.webp" : ".webp");
        return Path.Combine(_rootPath, parts[0], name);
    }

    private static async Task WriteNewFileAsync(
        string path, byte[] bytes, CancellationToken cancellationToken)
    {
        bool created = false;

        try
        {
            // CreateNew avoids overwriting an existing asset.
            await using var stream = new FileStream(
                path, FileMode.CreateNew, FileAccess.Write, FileShare.None,
                bufferSize: 81920, options: FileOptions.Asynchronous);

            created = true;
            await stream.WriteAsync(bytes.AsMemory(), cancellationToken);
            await stream.FlushAsync(cancellationToken);
        }
        catch
        {
            if (created) TryDelete(path);
            throw;
        }
    }

    private static void DeleteIfPresent(string path)
    {
        try { File.Delete(path); }
        catch (DirectoryNotFoundException) { }
    }

    private static void TryDelete(string path)
    {
        // Best-effort cleanup must not mask the original upload failure.
        try { DeleteIfPresent(path); }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }
}
