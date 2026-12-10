using System.ComponentModel.DataAnnotations;

namespace DasaMode.Application.DTOs;

public sealed record ReorderProductImagesDto(
    [Required, MinLength(1)] int[] ImageIds
);