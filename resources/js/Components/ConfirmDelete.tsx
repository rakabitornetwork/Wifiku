import { router } from '@inertiajs/react';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/Components/ui/Button';
import { Modal } from '@/Components/ui/Modal';

type Props = { url: string; title: string; description: string };

/** Tombol hapus beserta dialog konfirmasinya. */
export function ConfirmDelete(props: Props) {
    const [open, setOpen] = useState(false);

    return (
        <>
            <Button variant="remove" size="icon" onClick={() => setOpen(true)} aria-label="Hapus">
                <Trash2 className="size-4" />
            </Button>
            <ConfirmDeleteModal {...props} open={open} onClose={() => setOpen(false)} />
        </>
    );
}

/** Dialog konfirmasi saja, untuk pemicu di luar tombol (mis. item pada menu aksi). */
export function ConfirmDeleteModal({ url, title, description, open, onClose }: Props & { open: boolean; onClose: () => void }) {
    const [processing, setProcessing] = useState(false);

    const submit = () =>
        router.delete(url, {
            preserveScroll: true,
            onStart: () => setProcessing(true),
            onFinish: () => {
                setProcessing(false);
                onClose();
            },
        });

    return (
        <Modal
            open={open}
            title={title}
            onClose={onClose}
            footer={
                <>
                    <Button variant="close" onClick={onClose}>
                        Batal
                    </Button>
                    <Button variant="danger" onClick={submit} disabled={processing}>
                        {processing ? 'Menghapus...' : 'Hapus'}
                    </Button>
                </>
            }
        >
            <p className="text-sm text-muted-foreground">{description}</p>
        </Modal>
    );
}
