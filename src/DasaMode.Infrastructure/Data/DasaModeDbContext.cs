using DasaMode.Domain.Entities;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace DasaMode.Infrastructure.Data;

public class DasaModeDbContext : IdentityDbContext
{
    public DasaModeDbContext(DbContextOptions<DasaModeDbContext> options)
        : base(options)
    {
    }

    public DbSet<Department> Departments => Set<Department>();
    public DbSet<Color> Colors => Set<Color>();
    public DbSet<SizeGroup> SizeGroups => Set<SizeGroup>();
    public DbSet<SizeOption> SizeOptions => Set<SizeOption>();
    public DbSet<SleeveStyle> SleeveStyles => Set<SleeveStyle>();
    public DbSet<NecklinesCollars> NecklinesCollars => Set<NecklinesCollars>();
    public DbSet<Seasons> Seasons => Set<Seasons>();
    public DbSet<Patterns> Patterns => Set<Patterns>();
    public DbSet<GarmentStyles> GarmentStyles => Set<GarmentStyles>();
    public DbSet<Materials> Materials => Set<Materials>();
    public DbSet<ClosureTypes> ClosureTypes => Set<ClosureTypes>();
    public DbSet<Occasions> Occasions => Set<Occasions>();
    public DbSet<Category> Categories => Set<Category>();
    public DbSet<ProductType> ProductTypes => Set<ProductType>();
    public DbSet<Product> Products => Set<Product>();
    public DbSet<ProductDepartment> ProductDepartments => Set<ProductDepartment>();
    public DbSet<ProductVariant> ProductVariants => Set<ProductVariant>();
    public DbSet<ProductImage> ProductImages => Set<ProductImage>();
    public DbSet<CustomerProfile> CustomerProfiles => Set<CustomerProfile>();
    public DbSet<Country> Countries => Set<Country>();
    public DbSet<Province> Provinces => Set<Province>();
    public DbSet<City> Cities => Set<City>();
    public DbSet<CustomerAddress> CustomerAddresses => Set<CustomerAddress>();


    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<CustomerProfile>(entity =>
        {
            entity.ToTable("CustomerProfiles", table =>
            {
                table.HasCheckConstraint(
                    "CK_CustomerProfiles_Gender",
                    "[Gender] IS NULL OR [Gender] BETWEEN 1 AND 4");
            });

            entity.Property(profile => profile.UserId)
                .IsRequired()
                .HasMaxLength(450);

            entity.Property(profile => profile.FirstName)
                .IsRequired()
                .HasMaxLength(100);

            entity.Property(profile => profile.LastName)
                .IsRequired()
                .HasMaxLength(100);

            entity.Property(profile => profile.Gender)
                .HasColumnType("tinyint");

            entity.Property(profile => profile.DateOfBirth)
                .HasColumnType("date");

            entity.Property(profile => profile.CreatedAtUtc)
                .HasColumnType("datetime2")
                .HasDefaultValueSql("SYSUTCDATETIME()");

            entity.Property(profile => profile.UpdatedAtUtc)
                .HasColumnType("datetime2");

            entity.HasIndex(profile => profile.UserId)
                .IsUnique();

            entity.HasOne<IdentityUser>()
                .WithOne()
                .HasForeignKey<CustomerProfile>(profile => profile.UserId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<Country>(entity =>
        {
            entity.ToTable("Countries");

            entity.Property(country => country.Name)
                .IsRequired()
                .HasMaxLength(100);

            entity.Property(country => country.Code)
                .IsRequired()
                .HasMaxLength(2);

            entity.Property(country => country.IsActive)
                .HasDefaultValue(true);

            entity.HasIndex(country => country.Code)
                .IsUnique();
        });

        modelBuilder.Entity<Province>(entity =>
        {
            entity.ToTable("Provinces");

            entity.Property(province => province.Name)
                .IsRequired()
                .HasMaxLength(100);

            entity.Property(province => province.Code)
                .IsRequired()
                .HasMaxLength(10);

            entity.Property(province => province.IsActive)
                .HasDefaultValue(true);

            entity.HasIndex(province => new { province.CountryId, province.Code })
                .IsUnique();

            entity.HasOne(province => province.Country)
                .WithMany(country => country.Provinces)
                .HasForeignKey(province => province.CountryId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<City>(entity =>
        {
            entity.ToTable("Cities");

            entity.Property(city => city.Name)
                .IsRequired()
                .HasMaxLength(150);

            entity.Property(city => city.IsActive)
                .HasDefaultValue(true);

            entity.HasIndex(city => new { city.ProvinceId, city.Name });

            entity.HasOne(city => city.Province)
                .WithMany(province => province.Cities)
                .HasForeignKey(city => city.ProvinceId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<CustomerAddress>(entity =>
        {
            entity.ToTable("CustomerAddresses");

            entity.Property(address => address.Label)
                .HasMaxLength(50);

            entity.Property(address => address.FirstName)
                .IsRequired()
                .HasMaxLength(100);

            entity.Property(address => address.LastName)
                .IsRequired()
                .HasMaxLength(100);

            entity.Property(address => address.Company)
                .HasMaxLength(150);

            entity.Property(address => address.AddressLine1)
                .IsRequired()
                .HasMaxLength(200);

            entity.Property(address => address.AddressLine2)
                .HasMaxLength(200);

            entity.Property(address => address.PostalCode)
                .IsRequired()
                .HasMaxLength(20);

            entity.Property(address => address.PhoneNumber)
                .HasMaxLength(30);

            entity.Property(address => address.CreatedAtUtc)
                .HasColumnType("datetime2")
                .HasDefaultValueSql("SYSUTCDATETIME()");

            entity.Property(address => address.UpdatedAtUtc)
                .HasColumnType("datetime2");

            // Distinct model index names are necessary because both use the same FK.
            entity.HasIndex(address => address.CustomerProfileId,
                    "IX_CustomerAddresses_DefaultShipping")
                .IsUnique()
                .HasFilter("[IsDefaultShipping] = 1");

            entity.HasIndex(address => address.CustomerProfileId,
                    "IX_CustomerAddresses_DefaultBilling")
                .IsUnique()
                .HasFilter("[IsDefaultBilling] = 1");

            entity.HasOne(address => address.CustomerProfile)
                .WithMany(profile => profile.Addresses)
                .HasForeignKey(address => address.CustomerProfileId)
                .OnDelete(DeleteBehavior.Restrict);

            entity.HasOne(address => address.City)
                .WithMany()
                .HasForeignKey(address => address.CityId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<Department>(entity =>
        {
            entity.Property(department => department.Name)
                .IsRequired()
                .HasMaxLength(100);

            entity.HasIndex(department => department.Name)
                .IsUnique();
        });

        modelBuilder.Entity<ProductImage>(entity =>
        {
            entity.ToTable("ProductImages", table =>
            {
                table.HasCheckConstraint(
                    "CK_ProductImages_SortOrder",
                    "[SortOrder] >= 0");

                table.HasCheckConstraint(
                    "CK_ProductImages_Dimensions",
                    "[Width] > 0 AND [Height] > 0");

                table.HasCheckConstraint(
                    "CK_ProductImages_FileSize",
                    "[FileSizeBytes] > 0");

                table.HasCheckConstraint(
                    "CK_ProductImages_ImageType",
                    "[ImageType] BETWEEN 1 AND 6");

                table.HasCheckConstraint(
                    "CK_ProductImages_ActivePrimary",
                    "[IsPrimary] = 0 OR [IsActive] = 1");
            });

            entity.HasKey(image => image.Id);

            entity.Property(image => image.StorageKey)
                .IsRequired()
                .HasMaxLength(500);

            entity.Property(image => image.AltText)
                .IsRequired()
                .HasMaxLength(250);

            entity.Property(image => image.ImageType)
                .HasConversion<byte>()
                .HasColumnType("tinyint");

            entity.Property(image => image.FileSizeBytes)
                .HasColumnType("bigint");

            entity.Property(image => image.ContentType)
                .IsRequired()
                .HasMaxLength(50);

            entity.Property(image => image.IsActive)
                .HasDefaultValue(true);

            entity.Property(image => image.CreatedAtUtc)
                .HasColumnType("datetime2")
                .HasDefaultValueSql("SYSUTCDATETIME()");

            entity.HasIndex(image => image.StorageKey)
                .IsUnique();

            entity.HasIndex(image => new
            {
                image.ProductId,
                image.ColorId,
                image.SortOrder
            });

            entity.HasIndex(image => image.ProductId)
                .IsUnique()
                .HasFilter("[IsPrimary] = 1 AND [IsActive] = 1");

            entity.HasOne(image => image.Product)
                .WithMany(product => product.ProductImages)
                .HasForeignKey(image => image.ProductId)
                .OnDelete(DeleteBehavior.Restrict);

            entity.HasOne(image => image.Color)
                .WithMany(color => color.ProductImages)
                .HasForeignKey(image => image.ColorId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<ProductVariant>(entity =>
        {
            entity.Property(variant => variant.Sku)
                .IsRequired()
                .HasMaxLength(100);
            entity.Property(variant => variant.Price)
                .HasPrecision(18, 2);
            entity.HasIndex(variant => variant.Sku)
                .IsUnique();
            entity.HasIndex(variant => new { variant.ProductId, variant.ColorId, variant.SizeOptionId })
                .IsUnique();

            entity.HasOne(variant => variant.Product)
                .WithMany(product => product.ProductVariants)
                .HasForeignKey(variant => variant.ProductId)
                .OnDelete(DeleteBehavior.Restrict);

            entity.HasOne(variant => variant.Color)
                .WithMany(color => color.ProductVariants)
                .HasForeignKey(variant => variant.ColorId)
                .OnDelete(DeleteBehavior.Restrict);

            entity.HasOne(variant => variant.SizeOption)
                .WithMany(sizeOption => sizeOption.ProductVariants)
                .HasForeignKey(variant => variant.SizeOptionId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<Category>(entity =>
        {
            entity.Property(category => category.Name)
                .IsRequired()
                .HasMaxLength(100);
            entity.Property(category => category.Slug)
                .IsRequired()
                .HasMaxLength(100);

            entity.HasIndex(category => category.Name)
                .IsUnique();
            entity.HasIndex(category => category.Slug)
                .IsUnique();
            entity.HasOne<Category>()
                .WithMany()
                .HasForeignKey(category => category.ParentCategoryId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<ProductType>(entity =>
        {
            entity.Property(productType => productType.Name)
                .IsRequired()
                .HasMaxLength(100);

            entity.HasIndex(productType => productType.Name)
                .IsUnique();
        });

        modelBuilder.Entity<Product>(entity =>
        {
            entity.Property(product => product.ImageLimit)
                .HasDefaultValue(Product.DefaultImageLimit);
            entity.ToTable("Products", table => table.HasCheckConstraint(
                "CK_Products_ImageLimit", $"[ImageLimit] BETWEEN 1 AND {Product.MaxImageLimit}"));

            entity.Property(product => product.Name)
                .IsRequired()
                .HasMaxLength(200);
            entity.Property(product => product.StyleCode)
                .HasMaxLength(100);
            entity.Property(product => product.Slug)
                .IsRequired()
                .HasMaxLength(200);
            entity.Property(product => product.Explain1).HasMaxLength(500);
            entity.Property(product => product.Explain2).HasMaxLength(500);
            entity.Property(product => product.Description1).HasMaxLength(2000);
            entity.Property(product => product.Description2).HasMaxLength(2000);
            entity.Property(product => product.Status).HasConversion<string>().HasMaxLength(20);
            entity.HasIndex(product => product.Slug).IsUnique();

            entity.HasOne<Category>().WithMany().HasForeignKey(product => product.CategoryId).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ProductType>().WithMany().HasForeignKey(product => product.ProductTypeId).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<SizeGroup>().WithMany().HasForeignKey(product => product.SizeGroupId).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<GarmentStyles>().WithMany().HasForeignKey(product => product.GarmentStyleId).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<Patterns>().WithMany().HasForeignKey(product => product.PatternId).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<Materials>().WithMany().HasForeignKey(product => product.MaterialId).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ClosureTypes>().WithMany().HasForeignKey(product => product.ClosureTypeId).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<NecklinesCollars>().WithMany().HasForeignKey(product => product.NecklineCollarId).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<SleeveStyle>().WithMany().HasForeignKey(product => product.SleeveStyleId).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<Seasons>().WithMany().HasForeignKey(product => product.SeasonId).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<Occasions>().WithMany().HasForeignKey(product => product.OccasionId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<ProductDepartment>(entity =>
        {
            entity.HasKey(productDepartment => new { productDepartment.ProductId, productDepartment.DepartmentId });

            entity.HasOne(productDepartment => productDepartment.Product)
                .WithMany(product => product.ProductDepartments)
                .HasForeignKey(productDepartment => productDepartment.ProductId)
                .OnDelete(DeleteBehavior.Restrict);

            entity.HasOne(productDepartment => productDepartment.Department)
                .WithMany(department => department.ProductDepartments)
                .HasForeignKey(productDepartment => productDepartment.DepartmentId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<Color>(entity =>
        {
            entity.Property(color => color.Name)
                .IsRequired()
                .HasMaxLength(100);

            entity.Property(color => color.HexCode)
                .HasMaxLength(7);

            entity.HasIndex(color => color.Name)
                .IsUnique();
        });

        modelBuilder.Entity<SizeGroup>(entity =>
        {
            entity.Property(group => group.Name)
                .IsRequired()
                .HasMaxLength(100);

            entity.HasIndex(group => group.Name)
                .IsUnique();
        });

        modelBuilder.Entity<SizeOption>(entity =>
        {
            entity.Property(option => option.Label)
                .IsRequired()
                .HasMaxLength(100);

            entity.HasIndex(option => new { option.SizeGroupId, option.Label })
                .IsUnique();

            entity.HasOne<SizeGroup>()
                .WithMany()
                .HasForeignKey(option => option.SizeGroupId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<SleeveStyle>(entity =>
        {
            entity.Property(style => style.Name)
                .IsRequired()
                .HasMaxLength(100);

            entity.HasIndex(style => style.Name)
                .IsUnique();
        });

        modelBuilder.Entity<NecklinesCollars>(entity =>
        {
            entity.Property(style => style.Name)
                .IsRequired()
                .HasMaxLength(100);

            entity.HasIndex(style => style.Name)
                .IsUnique();
        });

        modelBuilder.Entity<Seasons>(entity =>
        {
            entity.Property(season => season.Name)
                .IsRequired()
                .HasMaxLength(100);

            entity.HasIndex(season => season.Name)
                .IsUnique();
        });

        modelBuilder.Entity<Patterns>(entity =>
        {
            entity.Property(pattern => pattern.Name)
                .IsRequired()
                .HasMaxLength(100);

            entity.HasIndex(pattern => pattern.Name)
                .IsUnique();
        });

        modelBuilder.Entity<GarmentStyles>(entity =>
        {
            entity.Property(style => style.Name)
                .IsRequired()
                .HasMaxLength(100);

            entity.HasIndex(style => style.Name)
                .IsUnique();
        });

        modelBuilder.Entity<Materials>(entity =>
        {
            entity.Property(material => material.Name)
                .IsRequired()
                .HasMaxLength(100);

            entity.HasIndex(material => material.Name)
                .IsUnique();
        });

        modelBuilder.Entity<ClosureTypes>(entity =>
        {
            entity.Property(closureType => closureType.Name)
                .IsRequired()
                .HasMaxLength(100);

            entity.HasIndex(closureType => closureType.Name)
                .IsUnique();
        });

        modelBuilder.Entity<Occasions>(entity =>
        {
            entity.Property(occasion => occasion.Name)
                .IsRequired()
                .HasMaxLength(100);

            entity.HasIndex(occasion => occasion.Name)
                .IsUnique();
        });
    }


}
