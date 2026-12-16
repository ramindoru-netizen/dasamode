using DasaMode.Domain.Enums;

namespace DasaMode.Domain.Entities;

public class Product
{
    public const int DefaultImageLimit = 4;
    public const int MaxImageLimit = 24;

    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? StyleCode { get; set; }
    public string Slug { get; set; } = string.Empty;

    public int CategoryId { get; set; }
    public int ProductTypeId { get; set; }
    public int? SizeGroupId { get; set; }

    public int? GarmentStyleId { get; set; }
    public int? PatternId { get; set; }
    public int? MaterialId { get; set; }
    public int? ClosureTypeId { get; set; }
    public int? NecklineCollarId { get; set; }
    public int? SleeveStyleId { get; set; }
    public int? SeasonId { get; set; }
    public int? OccasionId { get; set; }

    public string? Explain1 { get; set; }
    public string? Explain2 { get; set; }
    public string? Description1 { get; set; }
    public string? Description2 { get; set; }

    public int ImageLimit { get; set; } = DefaultImageLimit;

    public ProductStatus Status { get; set; } = ProductStatus.Draft;
    public DateTime CreatedAtUtc { get; set; }
    public DateTime UpdatedAtUtc { get; set; }

    public ICollection<ProductDepartment> ProductDepartments { get; set; } = new List<ProductDepartment>();
    public ICollection<ProductVariant> ProductVariants { get; set; } = new List<ProductVariant>();
    public ICollection<ProductImage> ProductImages { get; set; } = new List<ProductImage>();
}
