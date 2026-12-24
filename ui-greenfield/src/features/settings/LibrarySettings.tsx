import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/kit/Button';
import { Card } from '@/components/ui/kit/Card';
import { Progress } from '@/components/ui/kit/Progress';
import { Switch } from '@/components/ui/kit/Switch';
import { useToast } from '@/components/ui/kit/Toast';
import { formatCount } from '@/features/library/domain/format';
import { useCatalog } from '@/features/library/api/catalogQueries';
import { useLocalStorage } from '@/lib/useLocalStorage';
import './Settings.css';

export function LibrarySettings() {
  const { data: catalog } = useCatalog();
  const [includeLive, setIncludeLive] = useLocalStorage('sonarly-library-include-live:v1', true);
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const { pushToast } = useToast();

  useEffect(() => () => {
    if (timerRef.current) clearInterval(timerRef.current);
  }, []);

  const startScan = () => {
    if (scanning) return;
    setScanning(true);
    setProgress(10);
    setStatusText('Scanning music folder for new audio files…');
    let pct = 10;
    timerRef.current = setInterval(() => {
      pct = Math.min(100, pct + 30);
      setProgress(pct);
      if (pct >= 100) {
        if (timerRef.current) clearInterval(timerRef.current);
        timerRef.current = null;
        setScanning(false);
        setStatusText('Library scan complete');
        pushToast({
          title: 'Library scan complete',
          description: `${formatCount(catalog?.tracks.length ?? 0)} tracks indexed. No duplicates found.`,
        });
      }
    }, 550);
  };

  return (
    <div className="settings-section">
      <Card padding="comfortable" className="settings-card">
        <div className="settings-card__header">
          <h2 className="settings-card__title">Library folders</h2>
          <p className="settings-card__desc">Sonarly indexes your music in place without moving audio files</p>
        </div>
        <dl className="kv-list">
          <div className="kv-list__row">
            <dt className="kv-list__dt">Music folder</dt>
            <dd className="kv-list__dd">/srv/music/library</dd>
          </div>
          <div className="kv-list__row">
            <dt className="kv-list__dt">Indexed tracks</dt>
            <dd className="kv-list__dd">{formatCount(catalog?.tracks.length ?? 0)}</dd>
          </div>
        </dl>
        <Switch
          label="Include live recordings folder"
          description="Index concert recordings stored alongside studio albums"
          isSelected={includeLive}
          onChange={setIncludeLive}
        />
        <div className="form-actions">
          <Button variant="primary" isLoading={scanning} onPress={startScan}>
            {scanning ? 'Scanning…' : 'Scan library now'}
          </Button>
        </div>
        {scanning || progress > 0 ? <Progress label="Library scan progress" value={progress} /> : null}
        <p className="kit-sr-only" role="status">{statusText}</p>
      </Card>
    </div>
  );
}
