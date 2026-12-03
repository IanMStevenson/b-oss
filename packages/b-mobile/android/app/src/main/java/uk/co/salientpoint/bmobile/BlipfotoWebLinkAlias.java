// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

package uk.co.salientpoint.bmobile;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

// Receives opted-in https://www.blipfoto.com links (AndroidManifest.xml, app-architecture.md §16),
// hands the URL to MainActivity and finishes. It is a separate Activity because BlipfotoLinksPlugin
// disables it at runtime: while this was an <activity-alias> of MainActivity, disabling it closed a
// running app that a link had started (b-oss#1107). The name predates that and stays, because
// Android stores the user's enabled state against it.
public class BlipfotoWebLinkAlias extends Activity {
  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    Intent received = getIntent();
    Uri url = received.getData();
    if (Intent.ACTION_VIEW.equals(received.getAction()) && url != null) {
      // Only the action and URL are passed on; nothing else the sender attached.
      startActivity(
          new Intent(Intent.ACTION_VIEW, url, this, MainActivity.class)
              .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
    }
    finish();
  }
}
