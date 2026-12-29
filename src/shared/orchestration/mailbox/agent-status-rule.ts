/** A group request accepts one answer. Other mail can carry later results. */
export const AGENT_MAIL_ANSWER_RULE =
  'Answer only what the mail asks. Group requests from teammates, including reviews, accept one answer each. Correct the error and retry on the same message id only if the failed attempt sent nothing. For other mail, you can reply to the same id again with a later result. Never send acknowledgements or thanks. Write plain sentences with normal spacing.'

/** The one rule for where work stands, said the same way in every help, preamble and guide. */
export const AGENT_STATUS_RULE = `Status never wakes: put where your work stands on your item (bot) or task (worker), and read theirs there. To answer an agent waiting on you, whether accepting or reporting the result, reply to its message (orca orchestration reply --id <msg>); to make one act, or to pass on your owner's decision or an instruction, send a question or handoff (--item <n> only for the recipient's item it is about). ${AGENT_MAIL_ANSWER_RULE}`

/** AGENT_STATUS_RULE for orchestration help: where each kind of agent keeps its status, and the
 *  one worker status send that is recorded instead of delivered. */
export const ORCHESTRATION_STATUS_RULE = `${AGENT_STATUS_RULE} A worker's is task-update --note; a bot's is its item (orca bot item comment). An active worker's --type status (the default) to its own coordinator is recorded there too and wakes no one, unless it carries --thread-id.`
