import coraImage from '../../assets/images/cora-image.png';

/**
 * The CORA logo (the atom-in-a-window image), used next to the wordmark and as
 * CORA's avatar in Ask. `size` is the height in px; the width follows the
 * image's own shape (about 1.4 times wider than tall).
 *
 * Imported rather than linked from /public so Vite fingerprints the file and
 * it works under any base path, including through the demo tunnel.
 */
const CoraMark = ({ size = 32 }: { size?: number }) => (
  <img
    src={coraImage}
    alt=''
    aria-hidden='true'
    className='flex-none select-none object-contain'
    style={{ height: size, width: 'auto' }}
    draggable={false}
  />
);

export default CoraMark;
