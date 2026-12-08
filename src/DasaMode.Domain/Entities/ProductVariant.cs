namespace DasaMode.Domain.Entities;

public class ProductVariant
{
    public int Id { get; set; }
    public int ProductId { get; set; }
    public int? ColorId { get; set; }
    public int? SizeOptionId { get; set; }

    public string Sku { get; set; } = string.Empty;
    public decimal Price { get; set; }
    public int StockQuantity { get; set; }
    public bool IsActive { get; set; } = true;

    public Product Product { get; set; } = null!;
    public Color? Color { get; set; }
    public SizeOption? SizeOption { get; set; }
}
