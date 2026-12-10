using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DasaMode.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class EnforceProductImageConstraints : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_ProductImages_ProductId_ColorId_IsPrimary",
                table: "ProductImages");

            migrationBuilder.AlterColumn<bool>(
                name: "IsActive",
                table: "ProductImages",
                type: "bit",
                nullable: false,
                defaultValue: true,
                oldClrType: typeof(bool),
                oldType: "bit");

            migrationBuilder.AlterColumn<DateTime>(
                name: "CreatedAtUtc",
                table: "ProductImages",
                type: "datetime2",
                nullable: false,
                defaultValueSql: "SYSUTCDATETIME()",
                oldClrType: typeof(DateTime),
                oldType: "datetime2");

            migrationBuilder.CreateIndex(
                name: "IX_ProductImages_ProductId",
                table: "ProductImages",
                column: "ProductId",
                unique: true,
                filter: "[IsPrimary] = 1 AND [IsActive] = 1");

            migrationBuilder.CreateIndex(
                name: "IX_ProductImages_ProductId_ColorId_SortOrder",
                table: "ProductImages",
                columns: new[] { "ProductId", "ColorId", "SortOrder" });

            migrationBuilder.CreateIndex(
                name: "IX_ProductImages_StorageKey",
                table: "ProductImages",
                column: "StorageKey",
                unique: true);

            migrationBuilder.AddCheckConstraint(
                name: "CK_ProductImages_ActivePrimary",
                table: "ProductImages",
                sql: "[IsPrimary] = 0 OR [IsActive] = 1");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ProductImages_Dimensions",
                table: "ProductImages",
                sql: "[Width] > 0 AND [Height] > 0");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ProductImages_FileSize",
                table: "ProductImages",
                sql: "[FileSizeBytes] > 0");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ProductImages_ImageType",
                table: "ProductImages",
                sql: "[ImageType] BETWEEN 1 AND 6");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ProductImages_SortOrder",
                table: "ProductImages",
                sql: "[SortOrder] >= 0");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_ProductImages_ProductId",
                table: "ProductImages");

            migrationBuilder.DropIndex(
                name: "IX_ProductImages_ProductId_ColorId_SortOrder",
                table: "ProductImages");

            migrationBuilder.DropIndex(
                name: "IX_ProductImages_StorageKey",
                table: "ProductImages");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ProductImages_ActivePrimary",
                table: "ProductImages");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ProductImages_Dimensions",
                table: "ProductImages");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ProductImages_FileSize",
                table: "ProductImages");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ProductImages_ImageType",
                table: "ProductImages");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ProductImages_SortOrder",
                table: "ProductImages");

            migrationBuilder.AlterColumn<bool>(
                name: "IsActive",
                table: "ProductImages",
                type: "bit",
                nullable: false,
                oldClrType: typeof(bool),
                oldType: "bit",
                oldDefaultValue: true);

            migrationBuilder.AlterColumn<DateTime>(
                name: "CreatedAtUtc",
                table: "ProductImages",
                type: "datetime2",
                nullable: false,
                oldClrType: typeof(DateTime),
                oldType: "datetime2",
                oldDefaultValueSql: "SYSUTCDATETIME()");

            migrationBuilder.CreateIndex(
                name: "IX_ProductImages_ProductId_ColorId_IsPrimary",
                table: "ProductImages",
                columns: new[] { "ProductId", "ColorId", "IsPrimary" });
        }
    }
}
