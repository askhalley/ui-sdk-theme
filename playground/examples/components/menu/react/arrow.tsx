"use client"

import {
  Menu,
  MenuArrow,
  MenuContent,
  MenuItem,
  MenuTrigger,
} from "@ui-sdk/react/menu"
import { useLog } from "../../../shared/react/log"

function Example() {
  const log = useLog()

  return (
    <Menu onAction={(value) => log(`Chose ${value}`)}>
      <MenuTrigger>Share</MenuTrigger>
      <MenuContent sideOffset={10}>
        <MenuArrow />
        <MenuItem value="copy">Copy link</MenuItem>
        <MenuItem value="email">Send by email</MenuItem>
        <MenuItem value="embed">Embed</MenuItem>
      </MenuContent>
    </Menu>
  )
}

export { Example }
