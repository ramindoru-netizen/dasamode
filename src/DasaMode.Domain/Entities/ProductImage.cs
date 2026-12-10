namespace DasaMode.Domain.Entities;

public class ProductImage
{
    public int Id { get; set; }
    public int ProductId { get; set; }
    public int? ColorId { get; set; }

    public string StorageKey { get; set; } = string.Empty;
    public string AltText { get; set; } = string.Empty;
    public byte ImageType { get; set; }
    public bool IsPrimary { get; set; }
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
    public int Width { get; set; }
    public int Height { get; set; }
    public long FileSizeBytes { get; set; }
    public string ContentType { get; set; } = string.Empty;
    public DateTime CreatedAtUtc { get; set; }

    public Product Product { get; set; } = null!;
    public Color? Color { get; set; }
}
