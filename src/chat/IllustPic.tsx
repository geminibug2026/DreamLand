// 삽화 한 장: 화면용 주소가 오면 그림, 오기 전에는 같은 크기의 빈 칸 (엑박이 뜨지 않게)
import { useEffect, useState, type MouseEvent, type Ref } from 'react';
import { GONE, useIllustUrl } from '../lib/useIllust';
import { Illust } from '../lib/illust';

/** 삽화 한 장. 읽는 동안은 엑박 대신 같은 크기의 빈 칸을 둔다 */
export function IllustPic({ id, alt, onClick, imgRef, w, h }: { id: string; alt: string; onClick?: (e: MouseEvent<HTMLImageElement>) => void; imgRef?: Ref<HTMLImageElement>; w?: number; h?: number }) {
  const src = useIllustUrl(id), known = !!(w && h), [ready, setReady] = useState(''); w ||= 832; h ||= 1216;
  // 막 그려 도착한 그림: 파일이 풀릴 때까지 같은 크기의 그리는 중 모습을 두었다가 부드럽게 나타난다 (빈 칸이 끼지 않게)
  const wait = !!src && src !== GONE && ready !== src && Illust.fresh(id);
  useEffect(() => { if (!wait) return; let on = true; const im = new Image(); im.src = src; void im.decode().catch(() => { }).finally(() => { if (on) setReady(src); }); return () => { on = false; }; }, [wait, src]);
  // 크기를 아는 그림은 풀리기 전에도 제 높이를 차지한다 (높이 0 이었다가 늘어나며 화면이 흔들리지 않게)
  return src && src !== GONE && !wait ? <img ref={imgRef} src={src} alt={alt} decoding="async" onClick={onClick} className={ready === src ? 'ill-in' : undefined} style={known ? { aspectRatio: `${w} / ${h}`, objectFit: 'cover' } : undefined} /> : <span className={'ill-wait' + (src === GONE ? ' gone' : '')} style={{ aspectRatio: `${w} / ${h}` }} role="img" aria-label={alt} />;
}
