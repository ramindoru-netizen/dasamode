using DasaMode.Domain.Entities;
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
    public DbSet<SleeveStyle> SleeveStyles => Set<SleeveStyle>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<Department>(entity =>
        {
            entity.Property(department => department.Name)
                .IsRequired()
                .HasMaxLength(100);

            entity.HasIndex(department => department.Name)
                .IsUnique();
        });

        modelBuilder.Entity<SleeveStyle>(entity =>
        {
            entity.Property(style => style.Name)
                .IsRequired()
                .HasMaxLength(100);

            entity.HasIndex(style => style.Name)
                .IsUnique();
        });
    }


}