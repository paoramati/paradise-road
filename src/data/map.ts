// The map, as plain data. Alpha Road is an oval around the island.
import { TUNING } from "./tuning";

// TWEAK ME: how wide and tall the oval is, as a share of the island's size.
export const ALPHA_ROAD = {
  halfWidth: TUNING.islandSize * 0.47, // east-west radius of the middle of the road
  halfHeight: TUNING.islandSize * 0.4, // north-south radius
};
