import { Icon } from '@/components/ui/kit/Icon';
import '../Playlists.css';

export function PlaylistMosaic({ covers, name }: { covers: readonly string[]; name: string }) {
  const unique = Array.from(new Set(covers)).slice(0, 4);
  if (unique.length < 4) {
    return (
      <div className="playlist-mosaic playlist-mosaic--placeholder" aria-hidden="true">
        <Icon name="listMusic" size={36} />
      </div>
    );
  }
  return (
    <div className="playlist-mosaic" role="img" aria-label={`${name} cover collage`}>
      {unique.map((url, i) => <img key={`${url}-${i}`} src={url} alt="" loading="lazy" />)}
    </div>
  );
}

