// The Calloway Gazette and the Calloway FM bulletins: what the city says about what you did.
// Story items come from the missions (a `news` step); street items come from your record.

export const HEADLINES = {
  pell: { head: 'BODY ON THE FERRY PIER', sub: 'Retired harbour inspector found at low tide holding an old ferry token',
    body: 'Arthur Pell, 81, was found under the old ferry pier in the early hours. Police have not said how he died. The night watchman who found him said the pier "has been quiet for fifty years".',
    radio: 'Police are asking anyone who was near the old ferry pier last night to come forward, after a body was found there at low tide.' },
  ruane: { head: 'SECOND MAN DEAD IN THE CANAL', sub: '"Same token, same fog," say harbour residents',
    body: 'Former shipping clerk Dennis Ruane was pulled from the canal yesterday morning. A brass ferry token was found in his hand. Detective Ruiz would not say whether the deaths are linked. Nobody else will say anything else.',
    radio: 'A second body has been found on the waterfront. Harbour residents are calling him the Ferryman. The police are calling for calm.' },
  letters: { head: 'THE FERRYMAN WRITES', sub: 'Calloway FM reads a killer\'s letters on air. One of them was a fake.',
    body: '"Nine fares are owed. I am collecting." Late-show host Lark Dunmore has apologised for a second letter, which she admits she wrote herself.',
    radio: 'Calloway FM would like to apologise to its listeners for the broadcast of a letter that was not genuine. The Ferryman is, we are told, very real.' },
  caught: { head: 'FERRYMAN CAUGHT ON THE PIER', sub: 'Night watchman, 76, charged with two murders',
    body: 'Silas Penrose, night watchman at the Ferry Piers for forty years, was arrested at the end of the old ferry pier. His mother and sister drowned when the Calloway Belle went down in 1971. Two of the three men who signed her seaworthy are dead.',
    radio: 'A man has been charged with the Ferryman killings. Owen Garrow, the last of the Calloway Belle\'s inspectors, is safe, and has asked for privacy.' },
  ledger: { head: 'ROW AT POLICE HQ', sub: 'Garage owner\'s "evidence" seized by Captain Dace',
    body: 'A ledger said to detail payments to councillors and police officers was handed in to police HQ last night. Captain Dace says it has been "logged". Nobody has seen it since.',
    radio: 'Police HQ says there is no truth in reports that evidence handed in last night has gone missing.' },
  convoy: { head: 'POLICE VAN ROBBED ON THE CAUSEWAY', sub: 'Fake officers, a real gunfight, and an empty evidence box',
    body: 'Two men dressed as police officers were arrested after a gunfight on the causeway. The box they were escorting was empty when it was opened. Councillor Halloran says he is "shocked".',
    radio: 'Reports of gunfire on the causeway last night. Police say the men involved were not police officers.' },
  fire: { head: 'FIRE AT STRAND GARAGE', sub: 'Arson suspected. Owner "not going anywhere".',
    body: 'Fire crews were called to the garage on the Strand in the small hours. Nobody was hurt. Bea Calloway says she will be open by Monday "with or without a roof".',
    radio: 'Arson is suspected in last night\'s fire at a garage on the Strand.' },
  ending_arrest: { head: 'HALLORAN ARRESTED', sub: 'Councillor charged over payments, a fire and a fake police convoy',
    body: 'Councillor Richard Halloran was taken off the Northpoint shore in handcuffs. The ledger he spent a month hunting was read into the record by Detective Ruiz, page by page.',
    radio: 'Councillor Halloran has been charged. Captain Dace has resigned. Strand Garage is open as usual.' },
  ending_tide: { head: 'COUNCILLOR MISSING AT NORTHPOINT', sub: 'Helicopter wreck found; Halloran\'s body has not been',
    body: 'The coastguard has called off the search near the lighthouse. Richard Halloran is presumed drowned. Detective Ruiz says the case against him "is closed either way".',
    radio: 'The search for Councillor Halloran has been called off. The Northpoint light is working again.' },
};

// What the city has seen you do lately, for the small print.
export function streetItems(stats) {
  const out = [];
  if (stats.wanted >= 3) out.push('A police chase through the city left two patrol cars wrecked and a lot of explaining to do.');
  if (stats.holdups) out.push(`Shopkeepers report ${stats.holdups} hold-up${stats.holdups > 1 ? 's' : ''} this week by "someone very calm".`);
  if (stats.stunts) out.push(`Daredevil driver seen jumping the ${stats.stunt || 'Canal Leap'}. Police "not amused".`);
  if (stats.fares) out.push('Strand cabbie praised for "getting there, mostly in one piece".');
  if (!out.length) out.push('Ferry Market traders say trade is up. Gulls are also up.');
  return out;
}

// One headline for the pause menu's "Latest news" line.
export function latest(ids) {
  const id = ids[ids.length - 1];
  return id && HEADLINES[id] ? HEADLINES[id].head : null;
}
