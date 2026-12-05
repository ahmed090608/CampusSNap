import { Post } from '../api';
import { FILTER_CSS } from '../filters';

interface Props { post: Post; className?: string; thumb?: boolean }

export default function PostImage({ post, className, thumb }: Props) {
  const o = post.overlayStyle || {};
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
