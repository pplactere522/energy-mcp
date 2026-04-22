import { useMemo } from 'react';
import type { MyDeviceListItem } from '../utilities/apiUtils';

export function useDeviceSearch(devices: MyDeviceListItem[], search: string) {
    return useMemo(() => {
        const lower = search.toLowerCase();
        return devices.filter(d => (d.device_name?.toLowerCase().includes(lower)));
    }, [search, devices]);
}
