"use client"

import { Field, FieldControl, FieldLabel } from "@ui-sdk/react/field"
import {
  type TriggerMenuDataItem,
  TriggerMenu,
  TriggerMenuContent,
  TriggerMenuInput,
  TriggerMenuItem,
  TriggerMenuList,
} from "@ui-sdk/react/trigger-menu"
import * as React from "react"

const issues = Array.from({ length: 10_000 }, (_, index) => ({
  value: `issue-${index + 1}`,
  label: `Issue ${index + 1}`,
}))

function visibleRows(
  scrollTop: number,
  height: number,
  count: number,
  row: number
) {
  const start = Math.max(0, Math.floor(scrollTop / row) - 4)
  const end = Math.min(count, Math.ceil((scrollTop + height) / row) + 4)
  return { start, end }
}

function scrollForRow(
  index: number,
  scrollTop: number,
  height: number,
  row: number
) {
  const top = index * row
  if (top < scrollTop) {
    return top
  }
  if (top + row > scrollTop + height) {
    return top + row - height
  }
  return scrollTop
}

const row = 32
const height = 256

function Example() {
  const scroller = React.useRef<HTMLDivElement>(null)
  const [scrollTop, setScrollTop] = React.useState(0)

  return (
    <TriggerMenu
      triggers={[{ char: "#", items: issues }]}
      onOpenChange={(open) => open && setScrollTop(0)}
      onHighlight={(value, { index }) => {
        const el = scroller.current
        if (el && index >= 0) {
          el.scrollTop = scrollForRow(index, el.scrollTop, el.clientHeight, row)
        }
      }}
    >
      <Field>
        <FieldLabel>Message</FieldLabel>
        <FieldControl
          render={<TriggerMenuInput placeholder="Type # to link an issue…" />}
        />
      </Field>
      <TriggerMenuContent>
        <div
          ref={scroller}
          onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
        >
          <TriggerMenuList>
            {(state) => {
              const items = state.items as TriggerMenuDataItem[]
              const { start, end } = visibleRows(
                scrollTop,
                height,
                items.length,
                row
              )
              return (
                <div style={{ height: items.length * row }}>
                  {items.slice(start, end).map((item, offset) => (
                    <TriggerMenuItem
                      key={item.value}
                      value={item.value}
                      label={item.label}
                      index={start + offset}
                      style={{ top: (start + offset) * row, height: row }}
                    >
                      {item.label}
                    </TriggerMenuItem>
                  ))}
                </div>
              )
            }}
          </TriggerMenuList>
        </div>
      </TriggerMenuContent>
    </TriggerMenu>
  )
}

export { Example }
