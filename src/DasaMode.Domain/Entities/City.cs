namespace DasaMode.Domain.Entities;

public class City
{
    public int Id { get; set; }

    public int ProvinceId { get; set; }

    public string Name { get; set; } = string.Empty;

    public bool IsActive { get; set; } = true;

    public Province Province { get; set; } = null!;
}