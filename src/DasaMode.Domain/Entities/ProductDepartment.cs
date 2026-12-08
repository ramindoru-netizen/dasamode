namespace DasaMode.Domain.Entities;

public class ProductDepartment
{
    public int ProductId { get; set; }
    public int DepartmentId { get; set; }

    public Product Product { get; set; } = null!;
    public Department Department { get; set; } = null!;
}
