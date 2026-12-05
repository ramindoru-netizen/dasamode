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