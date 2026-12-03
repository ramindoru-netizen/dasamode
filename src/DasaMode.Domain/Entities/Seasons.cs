namespace DasaMode.Domain.Entities;

public class Seasons
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public bool IsActive { get; set; } = true;
}
