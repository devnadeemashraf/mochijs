import { Badge, Box, Flex, Text } from '@radix-ui/themes';
import { Loader2 } from 'lucide-react';
import type { ReactElement } from 'react';
import type { StudioProgressEvent } from '../../shared/contracts.js';

export interface StudioProgressBarProps {
  readonly event: StudioProgressEvent;
  readonly compact?: boolean;
}

export function StudioProgressBar({
  event,
  compact = false,
}: StudioProgressBarProps): ReactElement {
  const clamped = Math.max(0, Math.min(100, Math.round(event.percent)));
  return (
    <Box
      data-studio-progress={event.scope}
      p={compact ? '2' : '3'}
      style={{
        background: 'rgba(15, 23, 42, 0.72)',
        border: '1px solid rgba(244, 114, 182, 0.25)',
        borderRadius: 8,
      }}
    >
      <Flex justify="between" align="center" gap="2" mb="2">
        <Flex align="center" gap="2" style={{ minWidth: 0 }}>
          {event.active ? (
            <Loader2 size={14} className="mochi-spin" color="var(--crimson-11)" />
          ) : null}
          <Text
            size={compact ? '1' : '2'}
            weight="bold"
            style={{
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {event.message}
          </Text>
        </Flex>
        <Badge color={event.error ? 'red' : 'crimson'} variant="soft" size="1">
          {clamped}%
        </Badge>
      </Flex>
      <div className="mochi-progress-track">
        <div className="mochi-progress-fill" style={{ width: `${clamped}%` }} />
      </div>
    </Box>
  );
}
