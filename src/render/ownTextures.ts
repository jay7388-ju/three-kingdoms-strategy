import { Texture } from 'pixi.js';

/**
 * 화면 하나가 직접 만든 그림들. 화면을 닫을 때 clear()로 함께 지운다.
 * Texture.from(캔버스)는 그림을 Pixi의 전역 저장소에 넣어 두어, 지우지 않으면 화면을 열 때마다 메모리에 쌓인다.
 * 여러 화면이 함께 쓰는 그림(부대·성벽·장수 얼굴)은 여기에 넣지 않는다
 */
export class OwnTextures {
  private readonly list = new Set<Texture>();

  add<T extends Texture>(t: T): T {
    this.list.add(t);
    t.once('destroy', () => this.list.delete(t));
    return t;
  }

  from(canvas: HTMLCanvasElement): Texture {
    return this.add(Texture.from(canvas, true));
  }

  clear() {
    for (const t of [...this.list]) t.destroy(true);
  }
}
