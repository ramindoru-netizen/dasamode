import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-product-sections',
  standalone: true,
  imports: [RouterLink],
  styleUrl: './product-sections.css',
  templateUrl: './product-sections.html',
})
export class ProductSections {}
