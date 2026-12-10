using System.IO;
using System.Threading;
using System.Threading.Tasks;

namespace DasaMode.Application.Interfaces;

public interface IImageStorageService
{
    Task<StoredProductImage> SaveAsync(
        int productId,
        Stream source,
        CancellationToken cancellationToken = default);

    Task<Stream?> OpenReadAsync(
        string storageKey,
        bool thumbnail = false,
        CancellationToken cancellationToken = default);

    Task DeleteAsync(
        string storageKey,
        CancellationToken cancellationToken = default);
}

public sealed record StoredProductImage(
    string StorageKey,
    int Width,
    int Height,
    long FileSizeBytes,
    string ContentType);