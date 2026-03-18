(function () {
  const ONE_TAP_CLIENT_URL = 'https://accounts.google.com/gsi/client';

  class CommonGoogleOneTap {
    constructor(clientId, keycloakOneTapUri) {
      this.clientId = clientId;
      this.keycloakOneTapUri = keycloakOneTapUri;
      this.hasBeenInitialized = false;

      this._init();
    }

    _init() {
      this._installScriptToHead();
    }

    async _onGoogleResponse(response) {
      const googleCredentialsData = new FormData();
      googleCredentialsData.append('credential', response.credential);

      try {
        const rawResponse = await fetch(this.keycloakOneTapUri, {
          method: 'POST',
          headers: {
            'Accept': 'application/json'
          },
          body: googleCredentialsData
        });
        const jsonResponse = await rawResponse.json();
        if (!rawResponse.ok || !jsonResponse || jsonResponse.success === false) {
          throw new Error(jsonResponse.data.errorDescription, { cause: jsonResponse });
        }

        const isRegistration = jsonResponse.registration;
        this._sendEventToDataLayer({
          event: 'User',
          user: {
            action: (isRegistration) ? 'register' : 'login',
            type: 'onetap',
            provider: 'google',
            from: (isRegistration) ? 'register' : 'login',
            sendDmEmail: undefined
          }
        });

        if (isRegistration) {
          window.dispatchEvent(new CustomEvent('google-one-tap:registration-success'));
          return;
        }

        window.dispatchEvent(new CustomEvent('google-one-tap:login-success'));
      } catch (e) {
        window.dispatchEvent(new CustomEvent('google-one-tap:response-error', {
          detail: e,
        }));
      }
    }

    _onScriptLoadSuccess() {
      if (this.hasBeenInitialized === true) {
        return;
      }

      this.hasBeenInitialized = true;

      let numberOfGoogleAvailabilityChecks = 0;
      const googleIsAvailableInterval = setInterval(() => {
        numberOfGoogleAvailabilityChecks++;
        if (numberOfGoogleAvailabilityChecks === 10) {
          // if the `google` variable is still not available after 10 seconds, it is probably blocked by something
          clearInterval(googleIsAvailableInterval);
          return;
        }

        if (typeof google === 'undefined') {
          return;
        }

        clearInterval(googleIsAvailableInterval);

        google.accounts.id.initialize({
          client_id: this.clientId,
          cancel_on_tap_outside: false,
          callback: this._onGoogleResponse.bind(this),
        });

        google.accounts.id.prompt((notification) => {
          // fires when google one tap is not displayed
          if (notification.isNotDisplayed()) {
            return;
          }

          // fires when google one tap is closed somehow
          if (notification.isSkippedMoment()) {
            const skipReason = notification.getSkippedReason();
            const skipReasonsToHandle = ['user_cancel', 'tap_outside'];
            if (skipReasonsToHandle.indexOf(skipReason) === -1) {
              return;
            }
          }

          // fires when google retrieves a credential
          if (notification.isDismissedMoment()) {
            return;
          }

          this._sendEventToDataLayer({
            event: 'auth_popup',
            auth_popup: {
              action: (notification.isDisplayed()) ? 'open' : 'close',
              from: 'googleonetap',
              tab: undefined,
            },
          });
        });
      }, 1000);
    }

    _onScriptLoadError() {
      console.log('Google OneTap initialization failed!');
    }

    _installScriptToHead() {
      const script = document.createElement('script');
      script.src = ONE_TAP_CLIENT_URL;
      script.onload = this._onScriptLoadSuccess.bind(this);
      script.onerror = this._onScriptLoadError.bind(this);
      document.head.appendChild(script);
    }

    _sendEventToDataLayer(data) {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push(data);
    }
  }

  window.initCommonGoogleOneTap = function (clientId, keycloakOneTapUri) {
    new CommonGoogleOneTap(clientId, keycloakOneTapUri);
  }
})();
