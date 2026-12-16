import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { storefrontImage, storefrontProducts } from './storefront-catalog';

const categoryImages = ['DM-BL-102', 'DM-DR-102', 'DM-TR-101', 'DM-JK-101'];
const newArrivalStyles = ['DM-BL-101', 'DM-DR-101', 'DM-JK-102'];

@Component({
  selector: 'app-storefront-home',
  imports: [RouterLink],
  templateUrl: './storefront-home.html',
  styleUrl: './storefront-home.css',
})
export class StorefrontHome {
  protected readonly categoryTiles = categoryImages.map(style =>
    storefrontProducts.find(product => product.styleCode === style)!);
  protected readonly newArrivals = newArrivalStyles.map(style =>
    storefrontProducts.find(product => product.styleCode === style)!);
  protected readonly image = storefrontImage;
}
