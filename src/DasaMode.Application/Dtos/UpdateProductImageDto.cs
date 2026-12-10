using System.ComponentModel.DataAnnotations;

namespace DasaMode.Application.DTOs;

public sealed record UpdateProductImageDto(
    [Range(1, int.MaxValue)] int? ColorId,
    [StringLength(250)] string? AltText,
    [Range(1, 6)] byte ImageType,
    [Required] bool? IsActive
);