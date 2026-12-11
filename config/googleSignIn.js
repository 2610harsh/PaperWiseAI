import { GoogleSignin } from '@react-native-google-signin/google-signin';

GoogleSignin.configure({
  webClientId: '965145844893-h56el6h2cgq01krb7niuqmfmishd9rsc.apps.googleusercontent.com',
  iosClientId: '965145844893-10j3e8q4dg2u167louutqg260to0hrrk.apps.googleusercontent.com',
  offlineAccess: false,
});

export default GoogleSignin;