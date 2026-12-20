export interface Star {
  x: number;
  y: number;
}

export interface Game {
  playing: boolean;
  score: number;
  lives: number;
  playerX: number;
  stars: Star[];
  nextStar: number; // seconds until another star appears
  left: boolean;
  right: boolean;
}
