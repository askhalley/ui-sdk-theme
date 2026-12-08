import * as React from "react"
import {
  Toast,
  ToastProgress,
  ToastRegion,
  ToastTitle,
  createToaster,
} from "@ui-sdk/react/toast"

function Example() {
  const [toast] = React.useState(() => createToaster())
  React.useEffect(
    () => () => {
      toast.dismiss()
    },
    [toast]
  )

  return (
    <>
      <button onClick={() => toast("Changes saved")}>Save Changes</button>
      <ToastRegion toaster={toast}>
        {() => (
          <Toast>
            <ToastTitle />
            <ToastProgress />
          </Toast>
        )}
      </ToastRegion>
    </>
  )
}

export { Example }
