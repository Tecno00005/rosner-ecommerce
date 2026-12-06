import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { sized } from '@/data/images'
import { asset } from '@/utils/asset'
import { cx } from '@/utils/format'

interface SmartImageProps {
  src: string
  alt: string
  className?: string
  imgClassName?: string
  /** atributo `sizes` do <img> */
  sizes?: string
  /** maior largura (px) que o CDN precisa entregar */
  maxWidth?: number
  /** carrega imediatamente (acima da dobra) */
  priority?: boolean
  /** object-position */
  position?: string
  fit?: 'cover' | 'contain'
  /** texto exibido no fallback */
  label?: string
  style?: CSSProperties
}

const WIDTHS = [320, 480, 640, 800, 1000, 1280, 1600, 2000]

type Status = 'loading' | 'loaded' | 'error'

function SmartImageInner({
  src,
  alt,
  className,
  imgClassName,
  sizes = '(max-width: 640px) 50vw, (max-width: 1100px) 33vw, 25vw',
  maxWidth = 1000,
  priority = false,
  position,
  fit = 'cover',
  label,
  style,
}: SmartImageProps) {
  // Sem origem (produto cadastrado sem foto): já nasce no fallback com monograma.
  const [status, setStatus] = useState<Status>(() => (src ? 'loading' : 'error'))
  const ref = useRef<HTMLImageElement>(null)

  // Imagens já em cache disparam `load` antes da hidratação: confere manualmente.
  useEffect(() => {
    const el = ref.current
    if (el?.complete) setStatus(el.naturalWidth > 0 ? 'loaded' : 'error')
  }, [])

  const widths = WIDTHS.filter((w) => w <= maxWidth)
  const srcSet = src ? widths.map((w) => `${sized(src, w)} ${w}w`).join(', ') : ''

  return (
    <span className={cx('simg', `simg--${status}`, className)} style={style}>
      {status !== 'error' && (
        <img
          ref={ref}
          className={cx('simg__img', imgClassName)}
          src={sized(src, Math.min(maxWidth, 800))}
          srcSet={srcSet}
          sizes={sizes}
          alt={alt}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          fetchPriority={priority ? 'high' : 'auto'}
          draggable={false}
          style={{ objectFit: fit, objectPosition: position }}
          onLoad={() => setStatus('loaded')}
          onError={() => setStatus('error')}
        />
      )}
      {status === 'error' && (
        <span className="simg__fallback" role="img" aria-label={alt}>
          <img className="simg__fallback-mark" src={asset('brand/rosner-logo.webp')} width={317} height={159} alt="" />

          <span className="simg__fallback-label">{label ?? 'ROSNER'}</span>
        </span>
      )}
    </span>
  )
}

/** Imagem com skeleton enquanto carrega e fallback elegante em caso de erro. */
export default function SmartImage(props: SmartImageProps) {
  // `key` reinicia o estado quando a origem muda.
  return <SmartImageInner key={props.src} {...props} />
}
