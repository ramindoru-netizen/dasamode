using DasaMode.Infrastructure.Data;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using DasaMode.Application.Interfaces;
using DasaMode.Infrastructure.Services;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllers();
builder.Services.AddOpenApi();

var connectionString = builder.Configuration.GetConnectionString("DefaultConnection")
    ?? throw new InvalidOperationException("DefaultConnection is missing.");

builder.Services.AddDbContext<DasaModeDbContext>(options =>
    options.UseSqlServer(connectionString));

var imageStorageRoot = builder.Configuration["ImageStorage:RootPath"]
    ?? throw new InvalidOperationException(
        "Image storage path is not configured.");

builder.Services.AddSingleton<IImageStorageService>(
    new LocalImageStorageService(imageStorageRoot));

builder.Services
    .AddIdentity<IdentityUser, IdentityRole>()
    .AddEntityFrameworkStores<DasaModeDbContext>();

builder.Services.AddAuthorization(options =>
{
    options.AddPolicy("Inventory.View", policy =>
        policy.RequireRole("Admin", "InventoryViewer"));

    options.AddPolicy("Products.View", policy =>
        policy.RequireRole(
            "Admin", "ProductViewer", "ProductCreator", "ProductEditor", "ProductDeleter"));

    options.AddPolicy("Products.Create", policy =>
        policy.RequireRole("Admin", "ProductCreator"));

    options.AddPolicy("Products.Edit", policy =>
        policy.RequireRole("Admin", "ProductEditor"));

    options.AddPolicy("Products.Delete", policy =>
        policy.RequireRole("Admin", "ProductDeleter"));
});

var app = builder.Build();

if (app.Environment.IsDevelopment() && args.Contains("create-staff-roles"))
{
    using var scope = app.Services.CreateScope();
    var roles = scope.ServiceProvider.GetRequiredService<RoleManager<IdentityRole>>();

    string[] staffRoles =
    [
        "InventoryViewer",
        "ProductViewer",
        "ProductCreator",
        "ProductEditor",
        "ProductDeleter"
    ];

    foreach (var roleName in staffRoles)
    {
        if (await roles.RoleExistsAsync(roleName))
        {
            Console.WriteLine($"Role '{roleName}' already exists.");
            continue;
        }

        Check(await roles.CreateAsync(new IdentityRole(roleName)));
        Console.WriteLine($"Role '{roleName}' created.");
    }

    return;
}

if (app.Environment.IsDevelopment() && args.Contains("create-admin"))
{
    var userName = app.Configuration["InitialAdmin:UserName"];
    var password = app.Configuration["InitialAdmin:Password"];

    if (string.IsNullOrWhiteSpace(userName) || string.IsNullOrWhiteSpace(password))
        throw new InvalidOperationException(
            "Set the InitialAdmin username and password in User Secrets.");

    using var scope = app.Services.CreateScope();
    var services = scope.ServiceProvider;
    var users = services.GetRequiredService<UserManager<IdentityUser>>();
    var roles = services.GetRequiredService<RoleManager<IdentityRole>>();
    var db = services.GetRequiredService<DasaModeDbContext>();

    await using var transaction = await db.Database.BeginTransactionAsync();

    if (!await roles.RoleExistsAsync("Admin"))
        Check(await roles.CreateAsync(new IdentityRole("Admin")));

    var admin = new IdentityUser { UserName = userName };
    Check(await users.CreateAsync(admin, password));
    Check(await users.AddToRoleAsync(admin, "Admin"));

    await transaction.CommitAsync();
    Console.WriteLine($"Administrator '{userName}' created.");
    return;
}

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();

    app.UseSwaggerUI(options =>
    {
        options.SwaggerEndpoint("/openapi/v1.json", "DasaMode API");
    });
}

app.UseHttpsRedirection();
app.UseStaticFiles();

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

app.Run();

static void Check(IdentityResult result)
{
    if (!result.Succeeded)
        throw new InvalidOperationException(
            string.Join("; ", result.Errors.Select(error => error.Description)));
}