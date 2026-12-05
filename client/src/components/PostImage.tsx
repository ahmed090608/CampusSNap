import { Post } from '../api';
import { FILTER_CSS } from '../filters';

interface Props { post: Post; className?: string; thumb?: boolean; controls?: boolean }

export default function PostImage({ post, className, thumb, controls }: Props) {
  const o = post.overlayStyle || {};

  if (post.mediaType === 'video') {
    if (thumb && post.thumbnailUrl) {
      return (
        <div className={`pimg ${className || ''}`}
          style={{ backgroundImage: `url(${post.thumbnailUrl})` }}>
          <span className="play-badge">▶</span>
        </div>
      );
    }
    return (
      <video
        className={`pimg ${className || ''}`}
        style={{ objectFit: 'cover', width: '100%', height: '100%', display: 'block' }}
        src={post.imageUrl}
        controls={!!controls}
        controlsList={controls ? undefined : 'nodownload'}
        preload="metadata"
        playsInline
        muted
      />
    );
  }

  const src = thumb && post.thumbnailUrl ? post.thumbnailUrl : post.imageUrl;
  return (
    <div className={`pimg ${className || ''}`}
      style={{ backgroundImage: `url(${src})`, filter: FILTER_CSS[post.filter] || 'none' }}>
      {post.textOverlay && (
        <span className="ptext"
          style={{
            left: `${o.x ?? 50}%`,
            top: `${o.y ?? 80}%`,
            fontSize: `${o.sizePct ?? 8}cqw`,
            color: o.color || '#ffffff',
          }}>
          {post.textOverlay}
        </span>
      )}
    </div>
  );
}
