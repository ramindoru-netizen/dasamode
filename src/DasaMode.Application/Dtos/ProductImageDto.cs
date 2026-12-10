namespace DasaMode.Application.DTOs;

public sealed record ProductImageDto(
    int Id,
    int ProductId,
    int? ColorId,
    string? ColorName,
    string? ColorHexCode,
    string AltText,
    byte ImageType,
    bool IsPrimary,
    int SortOrder,
    bool IsActive,
    int Width,
    int Height,
    long FileSizeBytes,
    string ContentType,
    DateTime CreatedAtUtc,
    string ImageUrl,
    string ThumbnailUrl
);