import { Container, Graphics, GraphicsContext } from 'pixi.js';

interface Glyph { graphics: Graphics; key: string; seen: number }
interface Shape { context: GraphicsContext; users: number }

// Immutable vector paths are shared by units with the same rings. No raster art or marker rules change.
export class RoleRingCache {
  private glyphs = new Map<string, Glyph>();
  private shapes = new Map<string, Shape>();
  private generation = 0;
  private cursor = 0;
  constructor(private parent: Container) { parent.on('destroyed', () => this.destroy()); }
  begin() { this.generation++; this.cursor = 0; }
  draw(id: string, x: number, y: number, radius: number, role?: number, clan?: number, tier?: number, hero = false) {
    if (role === undefined && clan === undefined && tier === undefined && !hero) return;
    const key = `${radius}:${role ?? ''}:${clan ?? ''}:${tier ?? ''}:${hero}`;
    let shape = this.shapes.get(key);
    if (!shape) {
      const context = new GraphicsContext(), r = radius;
      if (role !== undefined) context.ellipse(0, r * .8, r, r * .4).stroke({ width: 1.5, color: role, alpha: .65 });
      if (clan !== undefined) context.ellipse(0, r * .8, r + 2, (r + 2) * .4).stroke({ width: 2, color: clan, alpha: .9 });
      if (tier !== undefined) context.ellipse(0, r * .8, r - 2.5, (r - 2.5) * .4).stroke({ width: 1.5, color: tier, alpha: .85 });
      if (hero) {
        const hr = r + 3;
        context.ellipse(0, r * .8, hr, hr * .4).stroke({ width: 2, color: 0xf2c94c, alpha: .95 });
        for (const [px, py] of [[hr, 0], [-hr, 0], [0, hr * .4], [0, -hr * .4]]) context.circle(px, r * .8 + py, 1.8).fill(0xffe9a8);
      }
      shape = { context, users: 0 }; this.shapes.set(key, shape);
    }
    let glyph = this.glyphs.get(id);
    if (!glyph) {
      glyph = { graphics: new Graphics({ context: shape.context }), key, seen: 0 };
      shape.users++; this.parent.addChild(glyph.graphics); this.glyphs.set(id, glyph);
    } else if (glyph.key !== key) {
      this.shapes.get(glyph.key)!.users--;
      glyph.graphics.context = shape.context; glyph.key = key; shape.users++;
    }
    glyph.seen = this.generation; glyph.graphics.position.set(x, y);
    // Preserve the native colonist-then-mob drawing order, including after a removal or reorder.
    if (this.parent.children[this.cursor] !== glyph.graphics) this.parent.setChildIndex(glyph.graphics, this.cursor);
    this.cursor++;
  }
  end() {
    for (const [id, glyph] of this.glyphs) if (glyph.seen !== this.generation) {
      this.shapes.get(glyph.key)!.users--; glyph.graphics.destroy({ context: false }); this.glyphs.delete(id);
    }
    // Retain only a small warm pool beyond the styles actually used by live units.
    let idle = 0;
    for (const [key, shape] of this.shapes) if (!shape.users && ++idle > 64) { shape.context.destroy(); this.shapes.delete(key); }
  }
  destroy() {
    for (const glyph of this.glyphs.values()) if (!glyph.graphics.destroyed) glyph.graphics.destroy({ context: false });
    this.glyphs.clear(); for (const shape of this.shapes.values()) shape.context.destroy(); this.shapes.clear();
  }
  get size() { return this.glyphs.size; }
  get shapeCount() { return this.shapes.size; }
}
