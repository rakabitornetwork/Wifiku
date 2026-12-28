import { useEffect, useRef, useState } from 'react';

import type { Island } from './layout';
import type { NetworkScene } from './networkScene';

/** Perintah kamera; objek baru berarti bergerak lagi walau tujuannya sama. */
export type CameraFocus = { customerId: number } | { routerId: number | null | undefined };

type Props = {
    islands: Island[];
    visible: Set<number>;
    selectedId: number | null;
    focus: CameraFocus | null;
    selectable: boolean;
    onSelect: (id: number | null) => void;
    onFailed: () => void;
};

/** Jembatan React ke adegan three.js; three.js baru diunduh saat komponen ini tampil. */
export function NetworkCanvas(props: Props) {
    const { islands, visible, selectedId, focus, selectable } = props;
    const containerRef = useRef<HTMLDivElement>(null);
    const latest = useRef(props);
    latest.current = props;
    const [scene, setScene] = useState<NetworkScene | null>(null);
    const [ready, setReady] = useState(false);

    useEffect(() => {
        const container = containerRef.current;

        if (!container) {
            return;
        }

        const root = document.documentElement;
        const isDark = () => root.classList.contains('dark');
        let cancelled = false;
        let created: NetworkScene | undefined;
        const themeObserver = new MutationObserver(() => created?.setDark(isDark()));

        const teardown = () => {
            cancelled = true;
            themeObserver.disconnect();
            created?.dispose();
            created = undefined;
        };
        const fail = () => {
            if (!cancelled) {
                teardown();
                latest.current.onFailed();
            }
        };

        import('./networkScene')
            .then(({ createNetworkScene }) => {
                if (cancelled) {
                    return;
                }
                created = createNetworkScene(container, { dark: isDark(), selectable, onSelect: (id) => latest.current.onSelect(id), onReady: () => setReady(true), onLost: fail });
                themeObserver.observe(root, { attributeFilter: ['class'] });
                setScene(created);
            })
            .catch(fail);

        return teardown;
    }, [selectable]);

    useEffect(() => scene?.update(islands, visible), [scene, islands, visible]);
    useEffect(() => scene?.select(selectedId), [scene, selectedId]);
    useEffect(() => {
        if (!scene || !focus) {
            return;
        }
        if ('customerId' in focus) {
            scene.focusCustomer(focus.customerId);
        } else {
            scene.focusRouter(focus.routerId);
        }
    }, [scene, focus]);

    // `isolate`: label 3D memakai z-index sendiri, jangan sampai menimpa panel info atau header halaman.
    return (
        <div className="absolute inset-0 isolate">
            {!ready && <div className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">Menyiapkan tampilan 3D…</div>}
            <div ref={containerRef} className="absolute inset-0 overflow-hidden" aria-hidden="true" />
        </div>
    );
}
