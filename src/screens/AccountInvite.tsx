import { useState } from 'react'
import { useAccount } from '../online/account-state.ts'
import { hasServer } from '../online/client.ts'
import { Box, Button, Sheet } from '../ui/controls.tsx'
import { AccountForm } from './AccountPanel.tsx'
import './profile.css'
import './people.css'

/** Stands where something needs an account, with the way to get one. */
export const AccountInvite = ({ title, text }: { title: string; text: string }) => {
  const { username, ended } = useAccount()
  const [task, setTask] = useState<'register' | 'sign-in' | null>(null)
  if (!hasServer) return <Box><p>Online play isn't set up in this copy of Boxwood.</p></Box>
  return (
    <Box className="invite">
      <img src="/menu/friends.webp" width={330} height={257} alt="" draggable={false} />
      <div className="stack">
        <h2>{title}</h2>
        <p>{text}</p>
        <div className="row">
          {ended ? (
            <Button kind="primary" onClick={() => setTask('sign-in')}>
              Sign in again
            </Button>
          ) : (
            <>
              <Button kind="primary" onClick={() => setTask('register')}>
                Create an account
              </Button>
              <Button onClick={() => setTask('sign-in')}>Sign in</Button>
            </>
          )}
        </div>
      </div>
      <Sheet title={task === 'register' ? 'Create an account' : 'Sign in'} open={task !== null} onClose={() => setTask(null)}>
        {task && <AccountForm key={task} mode={task} name={username ?? ''} onSwitch={() => setTask(task === 'register' ? 'sign-in' : 'register')} onDone={() => setTask(null)} />}
      </Sheet>
    </Box>
  )
}
