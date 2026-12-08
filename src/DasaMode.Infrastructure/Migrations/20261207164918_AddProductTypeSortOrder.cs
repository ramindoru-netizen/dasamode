using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DasaMode.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddProductTypeSortOrder : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "SortOrder",
                table: "ProductTypes",
                type: "int",
                nullable: false,
                defaultValue: 0);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "SortOrder",
                table: "ProductTypes");
        }
    }
}
