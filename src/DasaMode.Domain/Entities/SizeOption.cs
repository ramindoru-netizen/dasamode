namespace DasaMode.Domain.Entities;

public class SizeOption
{
    public int Id { get; set; }
    public int SizeGroupId { get; set; }
    public string Label { get; set; } = string.Empty;
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;

    public ICollection<ProductVariant> ProductVariants { get; set; } = new List<ProductVariant>();
}
