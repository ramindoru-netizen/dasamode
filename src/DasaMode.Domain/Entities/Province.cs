namespace DasaMode.Domain.Entities;

public class Province
{
    public int Id { get; set; }

    public int CountryId { get; set; }

    public string Name { get; set; } = string.Empty;

    public string Code { get; set; } = string.Empty;

    public bool IsActive { get; set; } = true;

    public Country Country { get; set; } = null!;

    public ICollection<City> Cities { get; set; }
        = new List<City>();
}