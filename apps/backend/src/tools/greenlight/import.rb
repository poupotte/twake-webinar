# Creates, inside Greenlight 3, the users, rooms, settings and shares of one
# organization exported by exportOrganization.ts. Run it in the Greenlight
# container, then sync the recordings from BBB:
#
#   bundle exec rails runner tools/import.rb /tmp/export.json
#   bundle exec rake server_recordings_sync
#
# Users get the default role and sign in through the same SSO (provider
# "greenlight", external_id = the uuid of the SSO). Passwords are not set.
require 'json'
require 'stringio'

data = JSON.parse(File.read(ARGV.fetch(0)))
abort 'not a twake-bbb export' unless data['format'] == 'twake-bbb-export'

provider = 'greenlight'
role = Role.find_by(name: SettingGetter.new(setting_name: 'DefaultRole', provider:).call) ||
       Role.find_by!(name: 'User', provider:)

users = {}
data['users'].each do |row|
  user = User.find_or_initialize_by(email: row['email'], provider:)
  if user.new_record?
    user.name = row['name'].presence || row['email']
    user.external_id = row['uuid']
    user.role = role
    user.verified = true
    user.language = I18n.default_locale
    user.save!(validate: false)
  end
  users[row['email']] = user
end

options = MeetingOption.all.index_by(&:name)
data['rooms'].each do |row|
  owner = users[row['owner_email']] or next warn("#{row['friendly_id']}: owner #{row['owner_email']} not exported, skipped")
  room = Room.find_or_initialize_by(friendly_id: row['friendly_id'])
  next warn("#{row['friendly_id']}: already in Greenlight, skipped") unless room.new_record?

  room.assign_attributes(name: row['name'], user: owner, meeting_id: row['meeting_id'],
                         last_session: row['last_session'])
  # Room callbacks would draw a new friendly_id and meeting_id: keep ours
  room.save!(validate: false)
  room.update_columns(friendly_id: row['friendly_id'], meeting_id: row['meeting_id'])
  row['settings'].each do |name, value|
    option = options[name] or next
    RoomMeetingOption.find_or_initialize_by(room:, meeting_option: option).update!(value:)
  end
  row['shared_with'].each do |email|
    user = users[email] or next
    SharedAccess.find_or_create_by!(room:, user:)
  end
  if (file = row['presentation'])
    room.presentation.attach(io: StringIO.new(Base64.decode64(file['base64'])),
                             filename: file['filename'], content_type: file['content_type'])
  end
end

site = data['site_settings']
{
  'PrimaryColor' => site['primaryColor'], 'Terms' => site['termsUrl'],
  'PrivacyPolicy' => site['privacyUrl'], 'HelpCenter' => site['helpUrl'],
  'Maintenance' => site['maintenanceBanner'],
  'ShareRooms' => site['shareRooms']&.to_s, 'PreuploadPresentation' => site['presentationUpload']&.to_s,
  'DefaultRecordingVisibility' => site['defaultVisibility']
}.compact.each do |name, value|
  setting = Setting.find_by(name:) or next
  SiteSetting.find_or_initialize_by(setting:, provider:).update!(value:)
end

data['room_configuration'].each do |name, value|
  option = options[name] or next
  RoomsConfiguration.find_or_initialize_by(meeting_option: option, provider:).update!(value:)
end

puts "#{data['users'].size} users, #{data['rooms'].size} rooms imported"
