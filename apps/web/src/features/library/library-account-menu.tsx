import { GearIcon, SignOutIcon } from "@phosphor-icons/react"
import { Avatar, Button, Dropdown, Label } from "@heroui/react"
import { Suspense, use } from "react"

import type {
  DriveLibrarySnapshot,
  DriveLibraryUser,
} from "@/server/drive/library.server"

type LibraryAccountMenuProps = {
  user?: DriveLibrarySnapshot["user"]
}

export function LibraryAccountMenu({ user }: LibraryAccountMenuProps) {
  return (
    <>
      <Dropdown>
        <Button aria-label="Open account menu" isIconOnly variant="ghost">
          <Avatar size="sm">
            <Suspense fallback={<Avatar.Fallback>A</Avatar.Fallback>}>
              <AccountAvatar user={user} />
            </Suspense>
          </Avatar>
        </Button>
        <Dropdown.Popover placement="bottom end">
          <Dropdown.Menu
            aria-label="Account actions"
            disabledKeys={["settings"]}
            onAction={(key) => {
              if (key === "logout") {
                document
                  .querySelector<HTMLFormElement>("#logout-form")
                  ?.requestSubmit()
              }
            }}
          >
            <Dropdown.Item id="settings" textValue="Settings">
              <GearIcon aria-hidden="true" size={16} />
              <Label>Settings</Label>
            </Dropdown.Item>
            <Dropdown.Item id="logout" textValue="Log out" variant="danger">
              <SignOutIcon aria-hidden="true" size={16} />
              <Label>Log out</Label>
            </Dropdown.Item>
          </Dropdown.Menu>
        </Dropdown.Popover>
      </Dropdown>
      <form action="/api/auth/logout" id="logout-form" method="post" />
    </>
  )
}

function AccountAvatar({ user }: LibraryAccountMenuProps) {
  const profile = user && "then" in user ? use(user) : user
  return (
    <>
      {profile?.photoLink ? (
        <Avatar.Image
          alt={profile.displayName ?? "Your Google profile"}
          src={profile.photoLink}
        />
      ) : null}
      <Avatar.Fallback>{getInitials(profile)}</Avatar.Fallback>
    </>
  )
}

function getInitials(user?: DriveLibraryUser) {
  const words = user?.displayName?.trim().split(/\s+/).filter(Boolean)

  if (words?.length) {
    return words
      .slice(0, 2)
      .map((word) => word[0])
      .join("")
      .toUpperCase()
  }

  return user?.emailAddress?.[0]?.toUpperCase() ?? "A"
}
