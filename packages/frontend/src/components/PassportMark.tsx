import styles from './PassportVisual.module.css';

export function PassportMark({ fontSize = 11 }: { fontSize?: number }) {
  return <span className={styles.type} style={{ fontSize }}>ATPROTO</span>;
}
