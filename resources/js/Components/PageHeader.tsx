import { Head } from '@inertiajs/react';
import { type ReactNode } from 'react';

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
    return (
        <>
            <Head title={title} />
            <div className="mb-7 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
                    {description && <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>}
                </div>
                {actions && <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto lg:shrink-0 lg:justify-end [&>*]:grow [&>*]:justify-center lg:[&>*]:grow-0 whitespace-nowrap">{actions}</div>}
            </div>
        </>
    );
}
