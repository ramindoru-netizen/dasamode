namespace DasaMode.Domain.Entities;

public class CustomerAddress
{
    public int Id { get; set; }

    public int CustomerProfileId { get; set; }

    public string? Label { get; set; }

    public string FirstName { get; set; } = string.Empty;

    public string LastName { get; set; } = string.Empty;

    public string? Company { get; set; }

    public string AddressLine1 { get; set; } = string.Empty;

    public string? AddressLine2 { get; set; }

    public int CityId { get; set; }

    public string PostalCode { get; set; } = string.Empty;

    public string? PhoneNumber { get; set; }

    public bool IsDefaultShipping { get; set; }

    public bool IsDefaultBilling { get; set; }

    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;

    public DateTime? UpdatedAtUtc { get; set; }

    public CustomerProfile CustomerProfile { get; set; } = null!;

    public City City { get; set; } = null!;
}